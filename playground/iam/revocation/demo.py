"""Executable example of scoped, leased revocation state and a release fence."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Snapshot:
    scope: str
    epoch: int
    active: bool
    lease_until: int


@dataclass(frozen=True)
class Ticket:
    scope: str
    epoch: int
    expires_at: int


def apply(current, incoming):
    """Apply authenticated authoritative snapshots for a single scope."""
    if current.scope != incoming.scope:
        raise ValueError("different authority scope")
    if incoming.epoch < current.epoch:
        return current
    if incoming.epoch == current.epoch:
        if incoming.active != current.active:
            raise ValueError("contradictory state at one revision")
        if incoming.lease_until <= current.lease_until:
            return current
    return incoming


def may_release(ticket, fence, now):
    return (
        ticket.scope == fence.scope
        and ticket.epoch == fence.epoch
        and fence.active
        and now < min(ticket.expires_at, fence.lease_until)
    )


def exercise():
    scope = "T1/ada"
    before = Snapshot(scope, 17, True, 90)
    revoked = Snapshot(scope, 18, False, 100)
    restored = Snapshot(scope, 19, True, 120)
    ticket = Ticket(scope, 17, 115)

    assert may_release(ticket, before, 89)
    assert not may_release(ticket, before, 90)
    assert apply(before, revoked) == revoked
    assert apply(revoked, revoked) == revoked
    assert apply(revoked, before) == revoked
    assert not may_release(ticket, revoked, 89)
    assert not may_release(Ticket(scope, 18, 115), revoked, 89)
    assert apply(revoked, restored) == restored
    assert not may_release(ticket, restored, 100)
    assert may_release(Ticket(scope, 19, 110), restored, 109)
    assert not may_release(Ticket(scope, 19, 110), restored, 110)
    assert not may_release(Ticket("T2/ada", 19, 110), restored, 109)
    print("12 assertions passed for leased revocation and release fencing")


if __name__ == "__main__":
    exercise()
