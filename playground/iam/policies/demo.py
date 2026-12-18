"""Executable reference for label dominance and hybrid decision composition."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Label:
    level: int
    compartments: frozenset[str]

    def dominates(self, other):
        return self.level >= other.level and self.compartments >= other.compartments


def decide(*, tenant_matches, eligible_role, related, fresh_context,
           confidentiality_ok, veto, graph_revision, minimum_revision):
    """None represents unavailable evidence. Results are internal reason codes."""
    if not tenant_matches:
        return "Deny:TenantBoundary"
    if veto is True:
        return "Deny:ExplicitVeto"
    if graph_revision is None or graph_revision < minimum_revision:
        related = None
    required = (eligible_role, related, fresh_context, confidentiality_ok)
    if False in required:
        return "Deny:RequiredCondition"
    if veto is None or None in required:
        return "Deny:Indeterminate"
    return "Allow"


def exercise():
    compartment_a = frozenset({"A"})
    low = Label(1, compartment_a)
    high = Label(2, compartment_a)
    other = Label(2, frozenset({"B"}))
    assert high.dominates(low)
    assert not low.dominates(high)
    assert not high.dominates(other)
    assert not other.dominates(high)

    facts = dict(
        tenant_matches=True, eligible_role=True, related=True, fresh_context=True,
        confidentiality_ok=high.dominates(low), veto=False,
        graph_revision=13, minimum_revision=13,
    )

    def result(**changes):
        return decide(**(facts | changes))

    assert result() == "Allow"
    assert result(tenant_matches=False) == "Deny:TenantBoundary"
    assert result(related=False) == "Deny:RequiredCondition"
    assert result(graph_revision=12) == "Deny:Indeterminate"
    assert result(veto=True, graph_revision=12) == "Deny:ExplicitVeto"
    assert result(veto=None) == "Deny:Indeterminate"
    assert result(confidentiality_ok=False) == "Deny:RequiredCondition"
    assert result(fresh_context=False) == "Deny:RequiredCondition"
    print("12 assertions passed for label dominance and hybrid authorization")


if __name__ == "__main__":
    exercise()
