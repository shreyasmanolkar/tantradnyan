package lab.mac

import rego.v1

default allow := false

dominates(high, low) if {
    high.level >= low.level
    every compartment in low.compartments {
        compartment in high.compartments
    }
}

allow if {
    input.subject.tenant == input.resource.tenant
    input.destination.tenant == input.resource.tenant
    input.need_to_know == true
    dominates(input.subject.confidentiality, input.resource.confidentiality)
    dominates(input.destination.confidentiality, input.subject.confidentiality)
    dominates(input.resource.integrity, input.subject.integrity)
    dominates(input.subject.integrity, input.destination.integrity)
}
