"""Local authorization acceptance exercise with synthetic identities."""

from pathlib import Path
import sqlite3


def may_act(db, tenant, principal, action):
    return db.execute(
        """
        SELECT p.kind, p.person_id
        FROM principal AS p
        JOIN membership AS m ON m.principal_id = p.id
        JOIN entitlement AS e USING (tenant, principal_id)
        WHERE p.id = ? AND m.tenant = ? AND e.action = ?
          AND p.active = 1 AND m.active = 1
        """,
        (principal, tenant, action),
    ).fetchone()


def accept(db, tenant, subject, actor, approval, record, version, destination, key, now):
    """Accept an exact export tuple after the caller and task grant have been verified."""
    with db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            """
            SELECT a.approver
            FROM approval AS a
            JOIN record AS r ON r.tenant = a.tenant AND r.id = a.record_id
            WHERE a.tenant = ? AND a.id = ? AND a.subject = ? AND a.actor = ?
              AND a.record_id = ? AND a.version = ? AND a.destination = ?
              AND r.version = a.version AND a.expires_at > ?
            """,
            (tenant, approval, subject, actor, record, version, destination, now),
        ).fetchone()
        if row is None:
            return "denied"
        requester = may_act(db, tenant, subject, "export")
        agent = may_act(db, tenant, actor, "export")
        approver = may_act(db, tenant, row[0], "approve")
        if requester is None or agent is None or approver is None:
            return "denied"
        if requester[0] != "human" or agent[0] != "workload" or approver[0] != "human":
            return "denied"
        if requester[1] == approver[1]:
            return "denied"

        existing = db.execute(
            "SELECT id, approval_id FROM job WHERE tenant = ? AND actor = ? AND request_key = ?",
            (tenant, actor, key),
        ).fetchone()
        if existing is not None:
            return existing[0] if existing[1] == approval else "conflict"
        job = db.execute(
            """
            INSERT INTO job (tenant, approval_id, actor, request_key) VALUES (?, ?, ?, ?)
            ON CONFLICT (tenant, approval_id) DO NOTHING
            """,
            (tenant, approval, actor, key),
        )
        if job.rowcount == 0:
            return "conflict"
        db.execute("INSERT INTO outbox VALUES (?, 'export.accepted')", (job.lastrowid,))
        return job.lastrowid


def exercise():
    with sqlite3.connect(":memory:") as db:
        db.execute("PRAGMA foreign_keys = ON")
        db.executescript(Path(__file__).with_name("schema.sql").read_text())
        db.executescript(
            """
            INSERT INTO principal VALUES
                ('ada', 'human', 'person1', 1),
                ('ada-alt', 'human', 'person1', 1),
                ('bo', 'human', 'person2', 1),
                ('agent', 'workload', NULL, 1);
            INSERT INTO membership VALUES
                ('T1', 'ada', 1), ('T1', 'agent', 1), ('T1', 'bo', 1), ('T1', 'ada-alt', 1);
            INSERT INTO entitlement VALUES
                ('T1', 'ada', 'export'), ('T1', 'agent', 'export'),
                ('T1', 'bo', 'approve'), ('T1', 'ada-alt', 'approve');
            INSERT INTO record VALUES ('T1', 'R7', 12), ('T2', 'R7', 12);
            INSERT INTO approval VALUES
                ('T1', 'A1', 'R7', 12, 'ada', 'agent', 'bo', 'vault', 100),
                ('T1', 'A2', 'R7', 12, 'ada', 'agent', 'ada-alt', 'vault', 100),
                ('T1', 'A3', 'R7', 12, 'ada', 'agent', 'bo', 'vault', 100);
            """
        )

        def request(tenant="T1", approval="A1", destination="vault", key="K1", now=80):
            return accept(db, tenant, "ada", "agent", approval, "R7", 12, destination, key, now)

        assert request() == 1
        assert request() == 1
        assert request(key="K2") == "conflict"
        assert request(approval="A3") == "conflict"
        assert request(tenant="T2") == "denied"
        assert request(destination="outside") == "denied"
        assert request(approval="A2", key="K2") == "denied"
        assert request(now=100) == "denied"
        with db:
            db.execute("UPDATE membership SET active = 0 WHERE principal_id = 'ada'")
        assert request() == "denied"
        with db:
            db.execute("UPDATE membership SET active = 1 WHERE principal_id = 'ada'")
            db.execute("UPDATE record SET version = 13 WHERE tenant = 'T1'")
        assert request() == "denied"
        assert db.execute("SELECT COUNT(*) FROM job").fetchone() == (1,)
        assert db.execute("SELECT * FROM outbox").fetchall() == [(1, "export.accepted")]
    print(f"12 assertions passed with SQLite {sqlite3.sqlite_version}")


if __name__ == "__main__":
    exercise()
