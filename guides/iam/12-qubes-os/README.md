---
title: "Qubes OS: Security Through Compartmentalization"
status: review
audience: "Engineers familiar with desktop Linux, process credentials, authorization and trust boundaries"
technical_scope_as_of: "2026-12-23. Qubes OS 4.3 series with the 4.3.2 documentation and Xen 4.19 family."
asd_ste_reference: "Issue 9 (January 2025), inherited from the IAM guide for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent Qubes and Xen review, live Qubes lab runs and hardware-specific validation pending"
---

[Master index](../README.md) · [Module 11](../11-linux-iam/README.md) · [Implementation reference](IMPLEMENTATION.md) · [Evidence and review notes](RESEARCH.md)

# Module 12. Qubes OS: Security Through Compartmentalization

Ada receives R7 as an attachment from an unfamiliar sender. Her workstation also holds sensitive records and can administer the export fleet. Decide which environment may open R7, which environment may authenticate to the fleet, and what must cross between them. Then assume the document viewer or browser has already lost control of its own execution.

This chapter assumes the reader can trace a Linux operation from credentials to enforcement using [Module 11](../11-linux-iam/README.md). It covers a Qubes 4.3 desktop, its Xen and hardware boundaries, deliberate communication and recovery. It leaves exploit development, custom hypervisor design, detailed firmware provisioning and organization-specific accreditation outside the chapter. The central questions are which component contains a compromised workload, which policies admit a cross-qube effect, which authority can change those policies, and which evidence supports recovery.

## 12.1 Why Qubes OS exists

A desktop OS must run browsers, document viewers, drivers and ordinary business software while keeping one program from reading another's data. An attacker can reach code through HTML, fonts, PDFs, office documents and attached devices. A renderer compromise can be contained by a browser sandbox. If the attacker also obtains the browser's normal desktop authority, it can use whatever the OS, session and application grant to that identity. Two unsandboxed programs launched by the same account can often read the same user-owned files. There may also be session services, sockets or a clipboard available to both. The actual access still depends on the sandbox, object permissions and desktop configuration. [Linux IAM enforcement](../11-linux-iam/README.md#115-dac-and-filesystem-permissions), [Qubes security design goals](https://doc.qubes-os.org/en/r4.3/developer/system/security-design-goals.html)

| Boundary | What enforces it | Example and failure condition |
| --- | --- | --- |
| Permissions | Resource checks use credentials, ownership and policy. | An open is denied if the process lacks a grant. A compromised process retains all access the legitimate application had. |
| Process isolation | Page tables and kernel checks separate address spaces. Sandboxes can also restrict syscalls, IPC, paths and privileges. | A renderer cannot directly read another process's pages in ordinary operation. An overly broad broker grant or a shared kernel failure can affect the next boundary. |
| Virtualization | A hypervisor controls CPU and memory mappings for each guest, and the design limits devices and shared interfaces. | Guest root may control its own operating system. Other qubes' private memory and disks require a separate grant or failure. |
| Hardware enforcement | CPU privilege levels and second-level translation constrain execution and memory access. An IOMMU constrains device DMA when supported, enabled and correctly configured. | A guest or device has only modeled access to memory. Firmware, hardware defects and a faulty privileged configuration can invalidate assumptions. |

Linux uses a monolithic kernel with modular drivers. Kernel subsystems and loaded drivers share a kernel privilege domain. Qubes uses Xen beneath Linux and other guest operating systems. Moving some exposed functionality into separate domains is **microkernel-inspired** decomposition. A guest's Linux kernel still has its ordinary architecture. The trusted system includes more than Xen, and its exact components depend on the asset and execution path. Hardening Linux can restrict a browser substantially. For a threat model that includes loss of the browser's guest kernel, the extra VM boundary matters. [Qubes architecture](https://doc.qubes-os.org/en/r4.3/developer/system/architecture.html), [Xen documentation](https://xenbits.xen.org/docs/4.19-testing/)

### One compromised browser on Linux and Qubes

Assume a browser has lost control of its normal desktop authority after any internal renderer boundary, and a payroll credential lives outside the browser's intended role. In a conventional Linux setup, the credential in the same account's readable files can be exposed. A dedicated UID, stronger MAC or an independent VM can change that result. If the Linux kernel is compromised, its local permission checks can no longer protect the other workloads that depend on it. [Linux IAM process credentials](../11-linux-iam/README.md#119-process-identity-and-credential-propagation)

In Qubes, put browsing in one AppVM and payroll in another. Even a browser qube with compromised guest root should be unable to map payroll memory or open its private volume under the expected Xen and device-backend policy. It can still steal data entered or stored in the browser qube and request RPC or network actions that policy permits. A transfer of a hostile file, a shared login, an approval in the wrong window, a vulnerable GUI or backend, or a hypervisor failure can widen the effect. Test the actual paths alongside the intended VM topology. [Qubes security design goals](https://doc.qubes-os.org/en/r4.3/developer/system/security-design-goals.html), [Qubes GUI virtualization](https://doc.qubes-os.org/en/r4.3/developer/system/gui.html)

```mermaid
flowchart LR
  subgraph L["Conventional Linux example"]
    LB["Browser with desktop authority"] --> LC["Shared Linux kernel checks"]
    LC --> LF["Same-user readable files and allowed IPC"]
    LC --> LX["Other assets constrained by MAC and separate identities"]
  end
  subgraph Q["Qubes example"]
    QB["Browser guest kernel and browser files"] --> QX["Xen and restricted interfaces"]
    QX --> QP["Payroll guest with private storage"]
    QB --> QR["Explicit qrexec or operator-mediated transfer"]
    QR -->|"Only authorized effects"| QP
  end
```

## 12.2 Qubes OS architecture

A **qube** is a Qubes-managed security compartment backed by a Xen virtual machine. Xen boots on hardware. **Dom0**, Xen domain zero, is a privileged domain that runs the default Qubes administrative stack. **DomU** denotes an unprivileged guest from Xen's point of view. A domU can still be security-critical because it supplies a service or sees confidential traffic. [Qubes architecture](https://doc.qubes-os.org/en/r4.3/developer/system/architecture.html), [Xen documentation](https://xenbits.xen.org/docs/4.19-testing/)

```mermaid
flowchart TD
  H["CPU, RAM, firmware and IOMMU"] --> X["Xen hypervisor"]
  X --> D["Dom0: management and default GUI domain"]
  X --> A["AppVM: records or browser"]
  X --> T["TemplateVM: packages and root volume"]
  X --> F["Firewall service qube"]
  X --> N["Network driver qube"]
  X --> U["USB service qube"]
  T -->|"Root volume source"| A
  A -->|"Routed virtual link"| F --> N
  N -->|"Assigned PCI device"| NIC["Network controller"]
  U -->|"Assigned PCI controller"| USB["USB controller"]
  A -->|"Controlled GUI and RPC interfaces"| D
  D --> S["Configured storage pools and volume management"]
```

| Qube or role | Assignment of state and authority |
| --- | --- |
| AppVM, also called an app qube | Uses a template-derived root volume and has its own persistent private volume. Different AppVMs can share a template and keep separate homes. |
| TemplateVM | Maintains software and root filesystem state used by descendants. Template administrators and update sources have influence across those descendants. |
| DisposableVM, or DispVM | Runs from a disposable template and resets its instance state across lifetimes. Anonymous disposables normally clean up on shutdown. Named disposables retain their Qubes configuration and can serve predictable roles. |
| StandaloneVM | Owns its system filesystem independently. A standalone copied from a template does not receive that template's subsequent updates. A standalone can host a guest OS with different integration support. |
| Service qube, or service domain | Role such as a network driver domain, firewall, USB or audio provider. It is a use of a qube, independent of whether it is persistent or disposable. |
| Admin and GUI domains | Dom0 holds management authority. The standard GUI uses Dom0 by default. A supported separate GUI domain changes which component handles window rendering and trusted input. |

A standard workstation uses managed storage pools and private volumes rather than running a general-purpose separate storage qube for every workload. Xen's architecture can delegate device backends to driver domains, and Qubes supports several pool drivers. Identify the real storage backend and administrator authority for a given installation. A disk image visible only through its qube's virtual block device is isolated from peer guests by the storage and Xen configuration. Dom0 administration and control of the storage path remain in the trust model. [Qubes architecture](https://doc.qubes-os.org/en/r4.3/developer/system/architecture.html), [Qubes storage API](https://doc.qubes-os.org/projects/core-admin/en/latest/qubes-storage.html)

Dom0 controls domain creation, virtual hardware, attachment and policy. In the normal deployment it has no direct network access. Its package updates can be fetched through a designated update qube using the supported path. Keep browsers, document parsers and untrusted peripherals away from Dom0. Some domU-controlled data still reaches privileged components through management, GUI and qrexec interfaces. Minimizing parsers and network-exposed services in this role reduces the surfaces that can affect every compartment. [Qubes security design goals](https://doc.qubes-os.org/en/r4.3/developer/system/security-design-goals.html), [Qubes updates](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-update.html)

## 12.3 Xen and virtualization security

Xen is a **type-1 hypervisor**. It runs directly on the machine and schedules guest virtual CPUs on physical CPUs. Guests run their own kernels under hardware virtualization or compatible paravirtualized interfaces. In a hardware-assisted configuration, the guest maps virtual addresses to its view of physical memory and a second translation maps that memory to permitted machine pages. EPT and NPT are names for such translation on supported Intel and AMD systems. Xen controls those mappings and shares pages only through explicit interfaces, subject to policy and correct implementation. Scheduling provides temporal access to CPU resources and can introduce resource contention between domains. [Xen 4.19 documentation](https://xenbits.xen.org/docs/4.19-testing/), [Qubes 4.3 release notes](https://doc.qubes-os.org/en/r4.3/developer/releases/4_3/release-notes.html)

VM input and output need explicit channels. Xen event channels support inter-domain notification, and grant tables enable mediated sharing of pages. A driver frontend in a guest can talk to a backend in another domain. Device models such as QEMU can emulate hardware for applicable HVM guests. The attack surface includes hypercalls, VM exits, shared-memory protocols, backends and emulation. Reducing emulated devices or moving an exposed backend into a restricted role can reduce some exposure. The active guest mode and device model matter. [Xen 4.19 documentation](https://xenbits.xen.org/docs/4.19-testing/), [Qubes qrexec internals](https://doc.qubes-os.org/en/r4.3/developer/services/qrexec-internals.html)

A PCI device can initiate **direct memory access** (**DMA**). CPU page tables do not govern its requests. The **IOMMU** maps device-visible addresses to assigned memory, and interrupt remapping constrains interrupt delivery on supported systems. PCI topology, device reset support and firmware configuration affect whether a device can be assigned safely. Treat devices that cannot be separated safely as belonging to the same trust boundary. Xen memory separation and IOMMU mappings are intended enforcement properties assuming correct hardware, firmware, configuration and Xen. They do not give unlimited confidentiality against shared CPU cache and timing channels, physical interference or a guest deliberately releasing data over an allowed channel. [Xen documentation](https://xenbits.xen.org/docs/4.19-testing/), [Qubes system requirements](https://doc.qubes-os.org/en/r4.3/user/hardware/system-requirements.html)

A **VM escape** crosses the expected guest boundary to affect another trust domain or gain higher authority. Its effects depend on the component reached. A compromised device backend has that backend's grants. A Xen or Dom0 compromise can undermine the entire workstation. Monitor Xen Security Advisories and the Qubes Security Bulletins. Compare affected features and Xen package versions with the Qubes advisory, apply the supported update and reboot when the advisory requires it. Verify the running hypervisor after reboot. The Xen 4.19 family named in the Qubes 4.3 release notes does not identify its installed patch level. [Xen advisories](https://xenbits.xen.org/xsa/), [Qubes security announcements](https://doc.qubes-os.org/en/r4.3/project-security/security.html)

## 12.4 Qubes as an IAM model

When Ada opens R7 from a Qubes terminal, the guest kernel still checks her process credentials against the file. A second request such as copying R7 to another qube involves both the source-domain context and the inter-qube policy. The same numeric UID in two qubes identifies two local account records in two guest kernels. Each can hold unrelated files, sessions and trust. The qrexec policy engine attributes a request to its calling qube through the trusted connection, while the target service runs under its configured local identity. It does not establish which natural person initiated the source action. Apply [principal modeling](../02-principals/README.md) and [enforcement placement](../07-enforcement/README.md) to both contexts. [Qubes qrexec internals](https://doc.qubes-os.org/en/r4.3/developer/services/qrexec-internals.html)

| IAM concept | Conventional Linux example | Qubes OS example |
| --- | --- | --- |
| Principal | Task credentials carry UID, GIDs and security state. | Human and guest task identities still exist. Inter-qube policy adds source and target domain context. |
| Isolation | Processes, DAC, MAC, namespaces and other configured controls. | Adds a Xen VM boundary around each assigned workload. |
| Administrative authority | Root, sudo and the authorities that manage the machine. | Dom0 administration and deliberately delegated management can alter the VM graph. Guest root normally governs only its guest. |
| Application separation | Separate processes or identities, sandboxed groups or separate VMs where configured. | Launch different activities in different qubes. Multiple programs in one qube still rely on the guest kernel. |
| Network access | Host or network namespace routing and firewall rules. | A configured NetVM chain, upstream filtering and independent RPC policy. |
| Disposable execution | Temporary processes or containers with explicitly managed state. | A separate disposable guest lifecycle with template-derived state. |
| Trusted environment | User, session, policy and system trust context. | A deliberately scoped qube, its parent template, devices, communications and controlling platform. |

These are architectural mappings. A qube is a managed VM with a kernel, devices and execution state. A Unix group grants membership used by a kernel. A color label helps a human recognize a window's compartment. It carries no confidentiality ordering or policy guarantee on its own. Actual policies can use selected tags and explicit qube names, and actual trust depends on software, network, storage and transfer paths. Creating, cloning, stopping or deleting a qube changes infrastructure state. Removing one cannot recall copied bytes or revoke an IdP session. Couple lifecycle events with external credential and data withdrawal as in [Module 8](../08-revocation/README.md) and [Module 9](../09-governance/README.md). [Qubes qrexec policy](https://doc.qubes-os.org/projects/core-qrexec/en/stable/qrexec-policy.html)

## 12.5 Design security compartments around work

Use different qubes when an activity can consume hostile inputs or has credentials that another activity should never reach. Each added qube costs memory, updates and operator attention. Separate by authority and expected input, then assign the minimum endpoints, devices and transfer services. Ada's workstation has an intake path for occasional R7 documents and a PAW, or privileged access workstation compartment, with a different identity and network path.

| Work | Qube plan | Boundary to verify |
| --- | --- | --- |
| Banking and financial activity | Use a dedicated qube with only banking sessions and no general web or email activity. | Verify destination and account in a known window, and keep statements out of personal browsing. |
| Personal and untrusted browsing | Keep persistent personal sessions in one qube. Use a minimally configured disposable for unfamiliar links. | Verify the disposable has no personal profile or stored credentials. |
| Development | Use a project qube for code and dependencies. Use a separate build or test qube for unfamiliar tools, with scoped repository access. | A process that can modify build input must not inherit release credentials. |
| Legal documents and email attachments | Receive in an email or intake qube. Preview in an offline disposable. Move approved content through designated staging into records. | Verify representative denied direct transfers and preserve provenance and required retention. |
| Cryptocurrency operations | Keep key custody separate from Internet-facing transaction preparation. Use organization-approved offline or hardware signing and verify intent using a trusted display. | A Qubes qube alone cannot establish the correctness of imported transaction details. |
| External USB devices | Land devices in the USB service qube and expose individual devices only to a specified low-trust destination when necessary. | Verify the physical port and the controller that owns it. Protect the primary input path. |
| Administration | Use a dedicated administrative qube with tightly scoped egress and separate privileged identity. | Keep ordinary email, personal sessions and arbitrary transfers away from the PAW. |

```mermaid
flowchart LR
  E["Email and unfamiliar sites"] --> I["Offline disposable preview"]
  I -->|"Approved safe representation"| S["Offline transfer staging"]
  S -->|"Explicit review and import"| R["Records qube"]
  P["Personal browser"] --> PN["Personal network route"]
  A["Admin qube"] --> AN["Management route"]
  B["Build qube"] -->|"Reviewed artifact"| G["Controlled release workflow"]
  U["USB service qube"] -->|"Chosen device only"| I
```

Consider cross-domain contamination in both directions. An ingress file can trigger a bug in a trusted parser. An outbound clipboard operation can disclose records. A compromised update source or shared template can reach several apparently separate qubes. Keep the number of routinely allowed pathways small, display names distinct enough for the operator, and verify that the wrong window or target is easy to recognize. For legal or financial use, measure completion time for authorized work, denied transfers in rehearsals, recovery time and access evidence. A design requiring frequent exceptions tends to shift the real boundary to operator judgment. [Qubes security design goals](https://doc.qubes-os.org/en/r4.3/developer/system/security-design-goals.html)

## 12.6 Templates and disposables

A TemplateVM supplies common system files and packages. At AppVM startup, its root volume usually starts from a snapshot of its source. Storage drivers can share unchanged blocks and redirect writes using copy-on-write. AppVM changes to the normal root volume are discarded across restart. A private volume backs persistent state such as `/home`, `/usr/local` and `/rw/config` in a typical Linux template. Check actual volume properties and bind-directory customizations. An AppVM can still persist malicious changes in its private state. [Qubes templates](https://doc.qubes-os.org/en/r4.3/user/templates/templates.html), [Qubes storage API](https://doc.qubes-os.org/projects/core-admin/en/latest/qubes-storage.html)

```mermaid
flowchart TD
  T["TemplateVM: maintained root volume"] -->|"Snapshot at start"| A["AppVM A: root view"]
  T -->|"Snapshot at start"| B["AppVM B: root view"]
  AP["A private volume"] --> A
  BP["B private volume"] --> B
  A --> AV["A temporary root writes"]
  B --> BV["B temporary root writes"]
```

Update packages in the template through supported tooling, shut it down, then restart its dependents to use updated root state. Update standalone guests independently. A template controlled by an attacker can distribute compromised files to its descendants on subsequent starts, and a clean template cannot repair compromised persistent state. Keep templates limited to maintenance and narrow the number of workloads that share especially sensitive trust roots. [Qubes updates](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-update.html)

A disposable template is normally a specially configured AppVM. Its private state can seed new disposables, so never seed it with secrets or sign-in sessions meant to disappear. An anonymous disposable starts with the chosen template state, runs a task such as a browser, and is cleaned up after shutdown. A named disposable can retain its management identity, including name and assignments, while its guest storage resets between starts. [Disposable customization](https://doc.qubes-os.org/en/r4.3/user/advanced-topics/disposable-customization.html), [Disposable implementation](https://doc.qubes-os.org/en/r4.3/developer/services/disposablevm-implementation.html)

```mermaid
flowchart LR
  A["Maintained TemplateVM"] --> B["Disposable template AppVM"]
  B --> C["New disposable guest"]
  C --> D["Run browser or viewer"]
  D -->|"Shutdown cleans up anonymous instance"| E["Instance state discarded"]
  D -->|"If policy and workflow permit"| F["External effects or returned file"]
  B --> G["Next instance starts from template state"]
```

An attacker can act during the session, send data over allowed connections, alter remote accounts or hand a malicious result back. A compromised base can recur in every new instance. Shutdown and reset are lifecycle controls, with no promise of physical media erasure or revocation of external effects. The documented **Edit/View in disposable** workflow can write back a changed file when it is saved. Verify whether the workflow returns data before using it with sensitive originals. [How to use disposables](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-use-disposables.html)

## 12.7 Inter-qube communication and RPC

A remote procedure call (**RPC**) asks another domain to run a named service. Qubes' **qrexec** has three distinct decisions. Policy determines whether the named service may connect for the source and requested target. The target runs a service endpoint under the selected guest account. The endpoint interprets the supplied bytes and controls the operation it performs on its own resources. Authorization of the channel provides no assurance that an attached file or result is benign. [Qubes qrexec](https://doc.qubes-os.org/en/r4.3/developer/services/qrexec.html), [Qubes qrexec internals](https://doc.qubes-os.org/en/r4.3/developer/services/qrexec-internals.html)

```mermaid
sequenceDiagram
  participant S as Source qube
  participant D as Qrexec daemon and policy engine
  participant U as Policy prompt if required
  participant T as Target qube
  S->>D: Named service, argument and target request
  D->>D: Bind source domain and match policy in order
  opt Ask rule matches
    D->>U: Show source, service and eligible targets
    U-->>D: Confirm permitted target or deny
  end
  alt Allowed
    D->>T: Start target service under selected account
    S->>T: Mediated data stream
    T-->>S: Service result
  else Denied
    D-->>S: Reject request
  end
```

For the common guest-to-guest path, an agent in the source asks the qrexec daemon in Dom0. The daemon submits the request to policy. When allowed, coordination starts the handler through the target agent and gives the guests a Xen virtual channel for data. The guest payload need not be opened or processed by a Dom0 application. Policy is evaluated in order, and the first matching rule governs `allow`, `deny` or `ask`. The 4.3 configuration reads ordered `.policy` files including local rules under `/etc/qubes/policy.d/` and runtime policy where configured. A rule matches service, argument, source and target. For `ask`, eligible target selection is policy-driven, so test all applicable rules together. Removing a grant affects later policy evaluations. Close or terminate a sensitive connection separately and verify the effect. [Qubes qrexec policy manual](https://doc.qubes-os.org/projects/core-qrexec/en/stable/qrexec-policy.html)

| Path | How it crosses and what to check |
| --- | --- |
| File copy | `qvm-copy` can request `qubes.Filecopy`. The receiver places files in an incoming directory keyed by source qube. Source control of bytes remains after transport. |
| Clipboard | The ordinary clipboard belongs to the guest session. A deliberate Qubes copy and paste sequence crosses the GUI-mediated global clipboard boundary. Plain text can still be sensitive or dangerous when interpreted by a shell. Check the current target before pasting. |
| URL and file opening | Qubes tools can submit a URL or file to another qube or disposable through configured services such as `qubes.OpenURL` or `qubes.OpenInVM`. The receiving program consumes untrusted input and can disclose request context to its network. Where opening supports edit-and-return, saved changes may cross back. |
| GUI | Guest GUI agents send window information and pixels through the GUI protocol to the GUI domain and receive selected input events. Application windows can draw their own content. The desktop adds the outer compartment label and frame. The GUI domain is security-critical. |
| Custom RPC | Define a narrow service with input validation, limits, explicit target and local execution account. Any process with the source qube's available route can attempt a request. Approve only when confirmation conveys enough information for the human to decide. |

[Qubes file copy](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-copy-and-move-files.html), [Qubes clipboard](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-copy-and-paste-text.html), [Qubes GUI virtualization](https://doc.qubes-os.org/en/r4.3/developer/system/gui.html), [Qubes qrexec](https://doc.qubes-os.org/en/r4.3/developer/services/qrexec.html)

### Worked example — admit an R7 summary into records

1. Receive the attachment in `intake`. Open a working copy in an offline disposable with a distinct template, no confidential data and no unnecessary inter-qube pathways. Inspect the contents there or reconstruct a constrained summary there. A conversion can fail or preserve misleading information.
2. Request a file copy from a staging qube to offline `records`. A specific `qubes.Filecopy` rule permits only the intended path with confirmation. Verify the request's labeled source and destination and approve the expected operation. Reject a surprise prompt. Keep the direct `intake` to `records` copy denied in the design.
3. The receiver writes the file under `~/QubesIncoming/<source>/`. Keep it in a designated incoming area until the operator checks expected provenance, format and content. Treat filenames, metadata and text as untrusted. Record the approval and import. An integrity comparison can detect unexpected byte changes under known inputs. It cannot establish content safety or human intent.
4. Verify the intended artifact exists only where expected and a denied direct request creates no file. The allowed copy created another copy of the data. Removing the rule blocks subsequent copies, while containment of the existing copy requires separate action.

The [file-transfer exercise](IMPLEMENTATION.md#8-copy-a-file-through-an-explicit-policy) uses a deliberate exception from a low-trust fixture to an offline destination with synthetic text so reviewers can observe each stage without moving an active document.

## 12.8 Network isolation

**NetVM** is the upstream network-provider relationship. A network driver qube such as `sys-net` holds the physical network controller. A **ProxyVM** is a conventional term for a downstream provider that forwards or proxies other qubes' traffic. A **FirewallVM** such as `sys-firewall` is a provider with a filtering role. Those names describe roles and properties. The provider of a client qube enforces its network filtering outside the client. In typical Qubes Linux networking, Xen virtual links are routed and NAT is applied along the chain, rather than placing all guests on the same bridged Ethernet segment. A qube with no NetVM has no path through Qubes virtual networking. qrexec and assigned devices can provide other channels. [Qubes networking](https://doc.qubes-os.org/en/r4.3/developer/system/networking.html), [Qubes firewall](https://doc.qubes-os.org/en/r4.3/user/security-in-qubes/firewall.html)

```mermaid
flowchart LR
  B["General browser qube"] --> F["sys-firewall"]
  A["Admin qube"] --> V["Dedicated VPN or management gateway qube"]
  V --> F
  W["Whonix-Workstation"] --> T["sys-whonix gateway"]
  T --> F
  F --> N["sys-net and assigned network controller"]
  N --> I["External network"]
  O["Offline vault: no NetVM"] -. "Separate RPC policy" .-> A
```

An intermediate gateway can restrict or tunnel client traffic independent of the client's guest user. A VPN design must explicitly reject direct fallback, unexpected DNS routes and IPv6 leakage when protection is required. It needs verification during startup, disconnect and failure, plus normal connection. Whonix separates an application workstation from a Tor gateway and provides a supported Qubes integration. Use the intended Whonix templates and policy, retain the gateway relationship and understand what site login and traffic correlation can still reveal. The Qubes network path supplies routing context, while a remote service authenticates a certificate, token or user account separately. [Whonix Qubes overview](https://www.whonix.org/wiki/Qubes), [Qubes 4.3 release notes](https://doc.qubes-os.org/en/r4.3/developer/releases/4_3/release-notes.html)

A compromised provider controls its own filtering and can observe, block or alter the traffic it handles within the limits of other layers. A separate downstream firewall keeps its own rules under its guest authority even when the uplink domain is compromised. It does not make the uplink trustworthy or protect against falsified service responses without endpoint authentication. Upstream nodes can observe traffic metadata. Use end-to-end protections, confirm intended positive and negative flows, and test route loss. Qubes firewall policy applies to network flows. Update proxy requests over qrexec have independent controls. [Qubes firewall](https://doc.qubes-os.org/en/r4.3/user/security-in-qubes/firewall.html)

## 12.9 Device isolation

An external peripheral exchanges data with host controllers and drivers even before an operator opens a file. A malicious USB device can present itself as a different device class or exercise the driver stack. With a USB service qube, PCI passthrough assigns the USB controller to `sys-usb` and puts the first USB parsing and driver interactions there. Under the intended IOMMU configuration, the controller's DMA is restricted to its assigned mappings. The guest can then broker an individual device to another qube. The destination driver and applications are exposed to the handed-off device and its content. [Qubes USB qubes](https://www.qubes-os.org/doc/USBVM/), [How to use devices](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-use-devices.html)

```mermaid
flowchart LR
  A["External USB device"] --> B["Physical USB controller"]
  B -->|"PCI assignment and IOMMU mappings"| U["sys-usb drivers"]
  U -->|"Explicit attachment of one USB device"| Q["Designated device intake qube"]
  Q -->|"Optional reviewed data transfer"| R["Records or work qube"]
  K["Trusted input path on supported hardware"] --> G["GUI domain"]
```

PCI assignment changes the domain that controls the full device. USB device attachment can use a forwarded device without transferring the whole controller. USB storage can also be exposed as a block device where appropriate. That exposes filesystem and content parsing in the receiving environment. Prefer the lowest exposure compatible with the task. For basic storage inspection, keep the mount and parser in an intake qube. Avoid attaching an unfamiliar input device to the primary input path. Shared controllers, incomplete resets and hardware topology can make reassignment or separation unsafe. Verify the actual controller and port before connecting anything. [Qubes certified hardware](https://doc.qubes-os.org/en/r4.3/user/hardware/certified-hardware/certified-hardware.html), [How to use PCI devices](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-use-pci-devices.html)

A webcam may appear as an internal USB device. Attach it only to the intended video qube when the hardware and workflow permit. Audio output and microphone input are mediated separately in supported Qubes configurations. The audio provider is part of the trust path for captured audio. Check which domain owns the physical audio controller and which qube has microphone access, then remove the attachment when done. Review actual microphone and camera access after suspend, resume or device reconnect. [How to use devices](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-use-devices.html)

## 12.10 Compare operating systems against the same threat

Compare default or common desktop deployments on supported hardware. An administrator can substantially change the architecture with optional virtualization, sandboxing, identity integration and hardware assignment. Ubuntu and Debian belong to the Linux family with Fedora. They differ in distribution policy and support, while sharing the kernel model. Windows 11 uses the NT kernel architecture and access tokens. Where enabled, Hyper-V is a type-1 hypervisor beneath the Windows root partition. macOS uses XNU, which combines Mach and BSD components, with Apple platform and application controls. Qubes uses Xen beneath a management domain and the guest OSes. [Linux LSM documentation](https://docs.kernel.org/security/lsm.html), [Microsoft AppContainer](https://learn.microsoft.com/en-us/windows/win32/secauthz/appcontainer-isolation), [Apple XNU](https://github.com/apple-oss-distributions/xnu), [Qubes architecture](https://doc.qubes-os.org/en/r4.3/developer/system/architecture.html)

| Platform | Kernel and virtualization | Application authority and communication | Administration and updates |
| --- | --- | --- | --- |
| Conventional Linux | One Linux kernel usually serves the desktop applications. KVM and other virtualization are available when configured. | UIDs, groups, DAC, capabilities, optional MAC, browser and application sandboxes. IPC and clipboard follow desktop and service policy. | Root or delegated administrators manage policy and software across the installation. Kernel, packages and separately installed apps have their own update channels. |
| Ubuntu | Linux with distribution-supported AppArmor policy and virtualization options. | Profiles can constrain selected programs. Verify profile attachment and application packages. | Conventional Linux management with Ubuntu release and package policy. Network-facing tools and plugged devices can share the host trust boundary. [Ubuntu AppArmor](https://ubuntu.com/server/docs/how-to/security/apparmor/) |
| Fedora | Linux with Fedora SELinux policy and virtualization options. | SELinux types and domains can further restrict processes. Installed desktop software and policy determine the actual isolation. | Conventional Linux administration with Fedora package and release lifecycles. [Fedora SELinux policy source](https://github.com/fedora-selinux/selinux-policy) |
| Debian | Linux with AppArmor support and virtualization options. | Debian package and profile selection determine confinement. Unix permissions and local IPC controls remain applicable. | Conventional Linux administration with Debian stable security maintenance and package policy. [Debian AppArmor package](https://packages.debian.org/trixie/apparmor), [Debian 13 release notes](https://www.debian.org/releases/trixie/release-notes/) |
| Windows 11 | NT runs the desktop. Hyper-V also supports VM isolation and virtualization-based security (**VBS**) on compatible configurations. Windows Sandbox provides a disposable VM on supported editions. | Access tokens and ACLs, integrity controls and AppContainer or other app isolation where used. Desktop application and broker interfaces remain important. | Administrator and elevation mechanisms, OS and application updates, and enterprise management tooling. Verify edition, hardware and actual policy. [Microsoft Hyper-V](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/overview), [Microsoft VBS](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/oem-vbs), [Microsoft Windows Sandbox](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/) |
| macOS | XNU and Apple platform controls. Virtualization is available for suitable workloads on supported hardware. Normal apps share the macOS kernel. | Unix permissions and ACLs, App Sandbox where used, privacy controls, Gatekeeper and other platform controls. User-approved or app-authorized sharing affects the boundary. | Local admin and managed policy, Apple updates and app-specific channels. Hardware and boot trust vary by Mac generation. [Apple Platform Security](https://support.apple.com/guide/security/welcome/web), [Apple App Sandbox](https://developer.apple.com/documentation/security/app-sandbox), [Apple Virtualization](https://developer.apple.com/documentation/virtualization) |
| Qubes OS | Xen runs separate guest kernels and Dom0. | Guest permissions still apply. Discrete qubes, mediated GUI, qrexec and routed devices give administrators additional boundaries. | Dom0 can control the entire trust graph. Supported updates cover Dom0/Xen and separately maintained templates and standalones. [Qubes updates](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-update.html) |

| Decision criterion | Conventional desktops | Qubes workstation |
| --- | --- | --- |
| Device and network isolation | A conventional system can sandbox applications, use protected DMA, host firewalls, VPNs and optional VMs. Many default physical drivers and network stacks still serve the host. Windows has Kernel DMA Protection on supported systems. | Common design assigns controllers to service qubes and routes workload traffic through selected providers. Device capability, topology and IOMMU support constrain it. |
| Malware containment | Depends on the program's credentials, sandbox, kernel integrity and access to IPC, documents or synced data. Dedicated VMs can create a stronger boundary. | Guest compromise threatens that qube's state and permitted paths. Shared templates, central control, GUI and hardware assumptions can affect several compartments. |
| Cross-application workflow | Seamless clipboard, storage access and IPC can be valuable and can also connect trust zones. Policies and application sandboxes differ. | Explicit transfer and routing can make trust transitions visible. Maintaining them adds operator work. |
| Usability and hardware | Usually lower overhead for general desktop use, broader driver coverage within each vendor's target and better compatibility with existing management workflows. Windows and macOS virtualization have their own requirements. | Concurrent qubes require RAM and storage. Check supported x86-64 virtualization and IOMMU features, compatibility, graphics, power management and input before adoption. |
| Threat-model fit | Fits general desktops and environments that need established fleet tooling or tighter workflow integration. An organization can configure dedicated hosts or VMs for its highest-risk roles. | Fits workflows where a hostile browser, attachment or peripheral must share a desk with a separately protected role. It leaves phishing, endpoint-side misuse, physical and shared-platform risks in scope for other controls. |

[Microsoft Kernel DMA Protection](https://learn.microsoft.com/en-us/windows/security/hardware-security/kernel-dma-protection-for-thunderbolt), [Qubes hardware requirements](https://doc.qubes-os.org/en/r4.3/user/hardware/system-requirements.html), [Qubes security design goals](https://doc.qubes-os.org/en/r4.3/developer/system/security-design-goals.html)

For a procurement decision, name the asset and attacker before comparing platforms. If the scenario is a fully compromised web guest next to an offline vault, compare whether an actual configured VM and its channel restrictions protect the vault. If the scenario is an operator approving an impostor's request, compare endpoint assurance and transaction approval. The claim “most secure Linux distribution” leaves those questions unspecified.

## 12.11 Threat model and security limits

The **trusted computing base** (**TCB**) is the set of components whose correct operation a stated security property depends on. For Qubes isolation this includes Xen, relevant CPU and firmware behavior, and privileged configuration. For confidentiality and integrity of records it also includes the administrative domain, relevant storage and GUI paths, any template ancestors, the records guest, and any deliberately trusted service. A component can be outside the TCB for one property and inside it for another. For example, an uplink may be outside the confidentiality boundary for authenticated encryption, while availability and traffic metadata depend on it. [Qubes security design goals](https://doc.qubes-os.org/en/r4.3/developer/system/security-design-goals.html), [Xen advisories](https://xenbits.xen.org/xsa/)

```mermaid
flowchart TD
  C["Browser compromise"] --> L["Browser files, credentials and active sessions"]
  C --> P["Permitted RPC and network effects"]
  C --> G["Guest-kernel compromise can expand local control"]
  G --> B["Xen, backend and GUI boundary"]
  B -->|"Boundary holds"| R["Other qubes remain separated"]
  B -->|"Shared privileged component fails"| M["Effects can reach multiple qubes"]
  T["Compromised shared template"] --> M
  D["Dom0, Xen or platform compromise"] --> M
```

| Threat or failed assumption | Likely scope and response |
| --- | --- |
| Malicious application, browser or document | Its qube's accessible files, credentials and connections are exposed. Isolate the qube and preserve evidence when required. Rotate credentials and inspect authorized outputs. |
| Compromised network or USB qube | Its traffic, devices and downstream interfaces are in scope. Switch or disconnect affected providers, consider inspection of peer clients and rebuild the service qube with supported configuration. |
| Xen, device backend or Dom0 flaw | The effect depends on the affected interface and acquired authority. A confirmed Dom0 or Xen compromise invalidates local cross-qube evidence. Rebuild through a trusted process and rotate exposed credentials from a separate trusted system. |
| Firmware, UEFI, microcode and hardware | These components can undercut boot and runtime assumptions. Verify platform support, provenance and patchability. Suspected firmware compromise requires a platform-level response, possibly replacement. |
| Side channels, resource sharing and physical access | Shared cache, timing, resource pressure or hands-on tampering can affect confidentiality or availability. Use physically separate equipment for workflows whose risk model requires it. Disk encryption protects selected at-rest scenarios and does not protect an unlocked compromised machine. |
| Supply-chain compromise | An image, signed but malicious component, template update or management distribution can propagate authority. Verify provenance, stage updates, retain trusted rebuild inputs and coordinate recovery across descendants. |
| Social engineering, wrong window or policy error | The operator can grant a real action under a misleading premise. Test confirmation behavior, target choices, deny paths and actual network or device assignments. Investigate receiver-side state and released copies. |

Hypervisor and admin-domain protection does not imply that a remote transaction is correct. Keep independent verification and approval around high-impact operations. Do not use intentional boundary failures to test this design. Use benign fixtures, expected denies and evidence of configuration to check that the intended routes hold under the stated assumptions.

## 12.12 Enterprise IAM and workstation design

A Qubes endpoint can maintain separate corporate, personal, case, developer and administrative sessions under the same human operator. Qubes owns compartment names, privileges, device assignments and communication. A directory or identity provider owns account proof, group entitlements, authentication policy and revocation. Guest enrollment can use distribution-supported identity clients. Qubes has no universal binding from a central identity to a named qube or guarantee that a guest agent measures hardware and management state correctly. Define that mapping, how it is provisioned and who can change it. [Module 9 governance](../09-governance/README.md), [Qubes qrexec](https://doc.qubes-os.org/en/r4.3/developer/services/qrexec.html)

| Deployment | Authority to separate | Additional enterprise controls and acceptance evidence |
| --- | --- | --- |
| Law firm | Keep matter documents, untrusted incoming documents and ordinary browsing in distinct compartments. | Enforce case membership, retention, ethical walls and legal holds through the document service and governing process. Verify negative transfers, authorized review and recoverability of held records. |
| Financial institution | Separate research, transaction approval, corporate identity and personal activity. | Use independent approval, step-up and remote transaction audit. Test approved route outages and confirm protections apply on a new session and on an existing connection. |
| Developer or security researcher | Separate untrusted code or sample inputs, build processes and source or release credentials. | Use approved sources, scoped repository credentials, isolated test infrastructure and an independently governed release pipeline. Review outputs before promotion. |
| Enterprise administrator or PAW | Put privileged login and management network access in a dedicated qube. Keep ordinary email, web and personal accounts away. | Use an authorized bastion or PAW service, phishing-resistant MFA, separate administrator identities, short-lived credentials and remote policy enforcement. Verify that the same action fails from the ordinary network and that offboarding stops active remote authority. |

For a remote access session, use the approved management route and authenticate the remote service. Keep short-lived SSH certificates, hardware-authenticator paths and secrets scoped to the qube that needs them. A deliberately split signer or secret agent can store a key offline and expose a limited operation over RPC. The approved service must bind signing to the intended operation and provide trustworthy confirmation. Moving custody to another qube does not keep a malicious frontend from asking it to perform an authorized but harmful operation. [Module 4 authentication](../04-authentication/README.md), [Module 10 workload capstone](../10-capstones/README.md#blueprint-c-zero-trust-cloud-microservices--autonomous-ai-agent-mesh)

Central configuration, asset inventory, managed VPN, endpoint detection, DLP, SIEM, compliance attestations and mobile device management are integrations. Test which components run inside guests, which see Dom0 or device assignments, and which depend on capabilities that a compartment intentionally lacks. Treat a single guest agent's “healthy” result as evidence about its coverage. Do not extend Dom0 privileges to unreviewed management software to satisfy a dashboard. Define patch evidence, recovery drills, authorized exceptions and how to verify zero standing admin access after closure.

## 12.13 Operate and recover the workstation

1. **Select hardware and install.** Consult Qubes requirements, certified hardware and compatibility evidence for the precise machine and release. Verify CPU virtualization, second-level translation, IOMMU and interrupt remapping, controller topology, RAM, storage and a trusted keyboard path. Verify the installer signature from trusted release keys, keep recovery media and backups, and test on a dedicated system before enrolling it. Selecting a disk in the installer can erase data. [Qubes signature verification](https://doc.qubes-os.org/en/r4.3/project-security/verifying-signatures.html), [Qubes hardware requirements](https://doc.qubes-os.org/en/r4.3/user/hardware/system-requirements.html), [Certified hardware](https://doc.qubes-os.org/en/r4.3/user/hardware/certified-hardware/certified-hardware.html), [Qubes downloads](https://www.qubes-os.org/downloads/)
2. **Decide boot assurance.** The reference 4.3 documentation says standard UEFI Secure Boot is not supported out of the box. Establish what your organization requires for boot integrity and reject deployments that cannot meet it. A separately maintained measured or verified boot approach requires independent compatibility and trust review. Keep account login and at-rest encryption distinct from boot-chain assurance. [Qubes FAQ](https://doc.qubes-os.org/en/r4.3/introduction/faq.html)
3. **Set up and patch.** Verify initial qubes, trusted input and update routing. Maintain Dom0 and Xen via Qubes-supported updates. Maintain each template and standalone with supported repositories, refresh dependent qubes and confirm active versions. Watch Qubes bulletins and hardware firmware support. Review the policy impact of upgrades, including changes to template inheritance or supported guests. [Qubes updates](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-update.html), [Qubes 4.3 release notes](https://doc.qubes-os.org/en/r4.3/developer/releases/4_3/release-notes.html)
4. **Version the configuration.** Keep an inventory of template versions, qube properties and local policy in an approved repository. Peer-review intended changes to qrexec, firewall, default disposable templates and device assignments. Record enough to reconstruct topology without putting secrets into logs. Retest two adjacent denied paths after a change and capture the active qube and device state.
5. **Exercise backup and recovery.** Make backups through the supported tool, protect backup media and passphrases independently, verify integrity and restore periodically into an isolated target. Inventory policies and other configuration outside the selected qubes. Inspect restored network and device bindings before startup. Select known-good media and data when responding to suspected compromise. [Qubes backup and restore](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-back-up-restore-and-migrate.html)
6. **Contain and investigate.** For a guest incident, disconnect its network and devices or stop it according to the incident plan, considering volatile evidence. Record qube name, template, time, decisions and recent transfers. Check available qrexec, system and remote service logs, and treat source-provided logs as suspect. Review neighboring qubes only according to exposed paths and shared dependencies. Rebuild from a trusted template and restore only evaluated data. When Dom0, Xen or firmware cannot be trusted, use a known-good system and recover the wider workstation.

## 12.14 Integrated security scenarios

### 1. Open a hostile document

**Threat and identity.** Ada's mail qube sees a hostile attachment. Its compromise would expose mail state. **Boundary and mechanism.** An offline disposable uses another guest kernel, separate instance storage and no configured network path. **Decision and channel.** The allowed open-in-disposable service receives a working copy over qrexec. Check the actual disposable template and any return path before opening it. **Failure and residual risk.** The viewer can control its own instance and edit an artifact for return. GUI and Xen remain part of the trust model. **Recovery.** Close the disposable, check termination, quarantine returned copies and review any external effects.

### 2. Browse a malicious site in a disposable

**Threat and identity.** An unfamiliar site reaches the browser in a clean web disposable without corporate sessions. **Boundary and mechanism.** Xen separates it from the records qube, and its network provider routes web traffic. **Decision and channel.** The connection follows the disposable's assigned NetVM and its firewall policy. Clipboard and file export need separate workflows. **Failure and residual risk.** The site can steal credentials entered there, and sessions or downloads sent elsewhere can persist. **Recovery.** Stop the disposable, revoke credentials used there and verify no saved state is present in the next instance.

### 3. Import a file into a trusted qube

**Threat and identity.** The source qube may construct hostile content or impersonate an expected workflow. **Boundary and mechanism.** The file moves only through an authorized service into a named receiver directory. **Decision and channel.** The policy engine identifies the source qube, matches service and target, and obtains confirmation where required. It then permits the sender and receiver to exchange bytes. **Failure and residual risk.** Broad earlier rules or an incorrect selection can admit unintended input. An approved transfer still leaves vulnerable parsers and false content in scope. **Recovery.** Stop further imports, quarantine the received file and inspect its downstream use. Tighten the policy and verify the denied path. [Worked transfer example](#worked-example--admit-an-r7-summary-into-records)

### 4. Run development tools in an isolated qube

**Threat and identity.** An untrusted dependency runs with the developer's build-qube identity. **Boundary and mechanism.** Build state and release secrets live in separate qubes and the signing workflow applies its own policy. **Decision and channel.** Repository access and package retrieval use limited network credentials. Promotion requires an explicit artifact transfer and independent checks. **Failure and residual risk.** A malicious build can poison the artifact or steal any scoped credentials available to it. Template compromise can affect clean-looking rebuilds. **Recovery.** Isolate the build qube, revoke its tokens, review artifacts and rebuild from known-good inputs and a trusted template.

### 5. Route sensitive traffic through a dedicated gateway

**Threat and identity.** An admin client needs a bounded route over a hostile uplink. **Boundary and mechanism.** Its NetVM is a dedicated management gateway with egress controls separate from the ordinary browser. **Decision and channel.** The gateway forwards only approved traffic, and the remote bastion verifies the administrator independently. **Failure and residual risk.** Route fallback, DNS leakage or compromised gateway software can expose traffic or cause a denial of service. Remote endpoint authentication still matters. **Recovery.** Stop traffic, repair or replace the gateway, then verify positive and negative routes under tunnel failure before reusing privileged credentials.

### 6. Isolate an external USB device

**Threat and identity.** An unfamiliar peripheral can exercise USB drivers or impersonate another device class. **Boundary and mechanism.** An isolated controller belongs to `sys-usb` under Xen with the required IOMMU properties. **Decision and channel.** An operator may attach one verified device to an intake qube. The device protocol then crosses into that guest. **Failure and residual risk.** Incorrect port mapping, trusted keyboard sharing or destination driver flaws can enlarge exposure. **Recovery.** Detach and disconnect the device, contain the USB and receiving qubes, and consider firmware or platform review if the hardware boundary is in doubt.

### 7. Recover from a compromised AppVM

**Threat and identity.** A persistent personal qube may have a malicious startup entry or copied session token. **Boundary and mechanism.** Its private volume is separate but persistent, and peer qubes have independent volumes. **Decision and channel.** Containment withdraws network, device and future transfer routes, then preserves evidence and stops the guest under the incident procedure. **Failure and residual risk.** Resetting the root overlay or upgrading its template leaves private-state modifications possible. Shared ancestors, permitted RPC and prior exports require investigation. **Recovery.** Use a fresh qube and known-good template, restore selectively verified data, rotate externally held credentials and start offline for the first verification.

### 8. Keep privileged credentials out of ordinary work

**Threat and identity.** A phishing attack compromises corporate email or the personal identity. The administrative account has separate authentication and approval. **Boundary and mechanism.** The PAW qube has no everyday mail tooling, uses a controlled route and keeps privileged credentials within its assigned workflow. **Decision and channel.** The operator selects the labeled admin qube. A bastion and IdP independently enforce privileged admission and authorize each operation as designed. **Failure and residual risk.** A persuaded operator can still approve a bad request, and the admin qube or shared desktop can be compromised. **Recovery.** Suspend privileges, revoke credentials and terminate remote sessions, then review authoritative remote activity before reissuing access.

[Implementation reference](IMPLEMENTATION.md) · [Evidence and review notes](RESEARCH.md) · [Master index](../README.md)

[Next module. Trace a signed request from the administration compartment into AWS IAM](../13-aws-iam/README.md)
