package lab.mac

import rego.v1

good := {
    "need_to_know": true,
    "subject": {"tenant": "T1",
        "confidentiality": {"level": 3, "compartments": ["A"]},
        "integrity": {"level": 2, "compartments": ["A"]}},
    "resource": {"tenant": "T1",
        "confidentiality": {"level": 2, "compartments": ["A"]},
        "integrity": {"level": 2, "compartments": ["A"]}},
    "destination": {"tenant": "T1",
        "confidentiality": {"level": 3, "compartments": ["A"]},
        "integrity": {"level": 1, "compartments": ["A"]}}
}

test_valid if {
    allow with input as good
}

test_no_read_up if {
    not allow with input as good with input.resource.confidentiality.level as 4
}

test_no_write_down if {
    not allow with input as good with input.destination.confidentiality.level as 2
}

test_no_read_down if {
    not allow with input as good with input.resource.integrity.level as 1
}

test_no_write_up if {
    not allow with input as good with input.destination.integrity.level as 3
}

test_need_to_know if {
    not allow with input as good with input.need_to_know as false
}

test_compartment if {
    not allow with input as good with input.resource.confidentiality.compartments as ["B"]
}
