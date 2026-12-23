---
title: "Linux IAM: From Login to Kernel Enforcement"
status: review
audience: "Engineers familiar with IAM fundamentals and basic Linux shell use"
technical_scope_as_of: "2026-12-23. Linux kernel interfaces with distribution-specific user-space examples."
asd_ste_reference: "Issue 9 (January 2025), inherited from the IAM guide for plain-language guidance"
reviewer: pending
last_reviewed: null
open_issues: "Independent Linux security review and full disposable-VM and directory integration runs pending"
---

[Master index](../README.md) · [Module 10](../10-capstones/README.md) · [Implementation reference](IMPLEMENTATION.md) · [Evidence and review notes](RESEARCH.md)

# Module 11. Linux IAM: From Login to Kernel Enforcement

The records-export platform needs a host that can keep its source files private even when a developer has shell access. Start with a concrete question. Ada runs `cat /srv/records/R7`. Which principal does the kernel see, which permissions apply, and what must change to stop her next read?

This chapter is for engineers who can use a shell and have worked through principal modeling, authentication, authorization, enforcement and revocation in Modules 1–10. It follows local Linux files and processes through service isolation, containers and centrally managed Linux access. It covers the host boundary. Application record policy, remote filesystem server semantics, kernel development and production directory deployment each require their own design. See the [enforcement module](../07-enforcement/README.md) and [capstones](../10-capstones/README.md) for the application boundary.

Keep four questions in view. Who resolves the account and verifies the login? How does the launcher turn that evidence into process credentials? Which kernel checks govern the requested effect? Which authorities can stop new logins, new operations and existing access?

## 11.1 Linux IAM architecture

Linux splits authority because different components own different facts. An account provider owns name and group records. A login application owns its authentication and admission flow. A privileged launcher establishes the task's credentials. The kernel owns the effect when the task requests a file, socket or other kernel object. A central directory can coordinate accounts across hosts while each host still enforces its own kernel and service policy.

```mermaid
flowchart TD
  A["Login request"] --> B["Login program or sshd"]
  B --> C["Name Service Switch: account and group lookup"]
  C --> D["Local files or directory client"]
  B --> E["Authentication and account policy: PAM or native SSH"]
  C --> F["Trusted launcher sets task credentials"]
  E --> F
  G["systemd unit or container runtime configuration"] --> F
  F --> H["Task issues a system call"]
  H --> I["Kernel resolves resource in namespace"]
  I --> J["Object permissions, capabilities and security hooks"]
  J --> K["Effect or error"]
```

Name Service Switch (**NSS**) resolves names and numeric IDs. Pluggable Authentication Modules (**PAM**) let an application call configurable user-space modules for authentication, account checks and session setup. A launcher uses kernel interfaces to set real and effective IDs and supplementary groups. Systemd can start a service under an assigned identity without an interactive login. Sudo authorizes a separate command and launches it with a specified identity. [NSS configuration](https://man7.org/linux/man-pages/man5/nsswitch.conf.5.html), [Linux-PAM configuration](https://man7.org/linux/man-pages/man5/pam.d.5.html), [systemd.exec](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html)

For a file operation the kernel uses discretionary access control (**DAC**), which includes mode bits and, where supported, access control lists (**ACLs**). Capabilities authorize specific privileged kernel operations. Linux Security Modules (**LSMs**) such as SELinux and AppArmor can impose mandatory access control (**MAC**) in addition to DAC. Namespaces change which resources a task can see and how IDs map. Control groups (**cgroups**) organize tasks for resource control and accounting. Each check uses the inputs relevant to its operation. There is no call back to a central directory on every local file open. [Kernel credentials](https://docs.kernel.org/security/credentials.html), [Kernel cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)

| General IAM concept | Linux implementation and boundary |
| --- | --- |
| Principal | The task is the immediate requester. Its credentials carry numeric IDs and security state. A UID alone establishes neither a human identity nor authentication assurance. |
| Identity store | Local files, LDAP directory or Active Directory. Each has an account namespace and an allocation authority. |
| Identity resolution | NSS and its providers translate names, IDs and memberships. A successful lookup proves only what the configured source returned. |
| Authentication | A PAM-aware program can use PAM to invoke verifiers and account policy. PAM is a framework. OpenSSH can verify public keys itself. |
| Role or group membership | Unix and directory groups can supply grants to DAC, ACLs and sudo. Unix groups have no built-in role activation, separation of duties or business policy. |
| Discretionary authorization | Mode bits and POSIX-style ACLs attach access rules to objects. |
| Privilege assignment | Sudo authorizes command execution. Setuid and file capabilities affect credentials during program execution under kernel rules. |
| Mandatory authorization | SELinux and AppArmor apply administrator-controlled confinement at kernel hooks. |
| Workload identity | A dedicated service UID identifies a local workload. A peer on another host needs separate evidence such as a managed service certificate. |
| Isolation boundary | Namespaces limit resource views and scope some authority. Cgroups control resources. MAC confines operations. |
| Audit evidence | Linux Audit, system journals and security events record different stages. Enabled rules, retention and delivery define coverage. |
| Provisioning and revocation | Admin tools and directory workflows manage accounts and groups. Effective withdrawal can require refreshing caches, ending sessions and stopping processes or jobs. |

A directory group can express who may join the records host. A kernel ACL can express who may open an inode. A rule requiring fresh MFA, case sponsorship and an approved export destination needs a separate application decision at the effect boundary. See [Module 6](../06-authorization/README.md) for ABAC and ReBAC and [Module 7](../07-enforcement/README.md) for policy and enforcement placement.

## 11.2 Linux identity model

A **UID** is a numeric user identifier and a **GID** is a numeric group identifier. The account record supplies a primary GID. A launcher typically loads additional groups via the configured membership lookup. The kernel keeps a supplementary GID list in the task credentials. A group entry need not list users whose primary GID is that group. NSS names label the IDs for people and tools. Renaming an account while preserving its UID leaves numeric file ownership intact. [credentials(7)](https://man7.org/linux/man-pages/man7/credentials.7.html), [passwd(5)](https://man7.org/linux/man-pages/man5/passwd.5.html)

| Credential | Use |
| --- | --- |
| Real UID and GID | Usually reflect the identity under which the program was started. Some interfaces, such as ordinary `access(2)`, use real IDs rather than the IDs used by a normal open. |
| Effective UID and GID | Represent the current effective identity for many checks. An eligible setuid or setgid executable can change these values. |
| Saved set-user-ID and set-group-ID | Preserve a value that an eligible program can switch back to. The saved set-user-ID is a credential field. The setuid bit is executable metadata. |
| Filesystem UID and GID | Linux uses these IDs, together with supplementary groups, for ordinary filesystem permission checks. They usually follow effective IDs. |
| Supplementary GIDs | Additional numeric groups inherited by child tasks. Changing a directory or local account record leaves the group list of an existing task in place. |

UID 0 in the initial user namespace has special treatment in Linux privilege rules. In a child user namespace, UID 0 can map to an ordinary host UID. System accounts and human accounts use the same kernel representation. A distribution's allocation ranges, restricted shells, locked passwords and provisioning practices distinguish their typical use. Users can share a UID only at the cost of sharing its numeric authority. Reusing a retired UID can give a new account access to old files, ACL entries or backups. Record the allocating authority, reserve non-overlapping ranges, and inventory retained ownership before reassignment. [capabilities(7)](https://man7.org/linux/man-pages/man7/capabilities.7.html), [user_namespaces(7)](https://man7.org/linux/man-pages/man7/user_namespaces.7.html)

Run `id`, `groups`, and `whoami` for a current shell. Compare `id ada` or `getent initgroups ada` with `id` inside Ada's actual session. The first commands query configured sources. The last reports credentials inherited by a child of that shell. Compare `stat -c '%u:%g %a %n' FILE` and `ls -ln FILE` with name-based output, then use `ps -p PID -o pid,ruid,euid,rgid,egid,args` to inspect a running task. [Identity and process exercises](IMPLEMENTATION.md)

## 11.3 Identity databases and NSS

| File | Typical local data |
| --- | --- |
| `/etc/passwd` | Login name, UID, primary GID, descriptive field, home and shell. An `x` in the password field normally directs authentication to shadow data. |
| `/etc/shadow` | Restricted password-verifier and account-aging fields. A leading `!` locks password use. Other authentication routes have separate rules. |
| `/etc/group` | Group name, GID and explicit list of members. |
| `/etc/gshadow` | Restricted group password, administrators and members on systems using shadow group files. |
| `/etc/nsswitch.conf` | Lookup order and result actions by database on glibc systems. It can select `files`, `sss`, `winbind` or other installed providers. |

Tools such as `useradd`, `groupadd` and `usermod` update local databases. A directory administrator uses the directory's provisioning path for remote records. NSS performs resolution. For example, `passwd: files sss` normally tries local files first, then SSSD when the configured result actions permit it. Actions can distinguish `SUCCESS`, `NOTFOUND`, `UNAVAIL` and `TRYAGAIN`. A successful local lookup can shadow a remote name. Membership initialization can use a separate `initgroups` policy. Test targeted lookups in both directions and check a real login because enumeration and targeted queries can behave differently. [nsswitch.conf(5)](https://man7.org/linux/man-pages/man5/nsswitch.conf.5.html), [shadow(5)](https://man7.org/linux/man-pages/man5/shadow.5.html), [gshadow(5)](https://man7.org/linux/man-pages/man5/gshadow.5.html)

SSSD can expose directory-derived identities to NSS and supply authentication and account services through PAM. Samba's Winbind can resolve Windows domain users and groups, map security identifiers (SIDs) to Unix IDs and support PAM. In Active Directory deployments, hosts can derive numeric IDs from SIDs or use directory-provided POSIX attributes where supported. Choose one consistent mapping for hosts sharing storage. Divergent mappings can change who owns the same file. [RHEL 9 AD integration](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/integrating_rhel_systems_directly_with_windows_active_directory/index), [Samba winbindd](https://www.samba.org/samba/docs/current/man-html/winbindd.8.html)

An offline host can have a cached UID and groups while authentication fails. It may also accept previously cached password evidence if configured to do so. Identity, membership, access and credential caches can have different lifetimes and failure behavior. Diagnose each independently. Compare `getent passwd NAME`, `getent initgroups NAME`, provider status and a new login. If DNS, clocks, directory transport or the provider fails, follow the approved outage policy. Measure denial and continuity with a disconnected test host before relying on cache expiry for offboarding. [SSSD troubleshooting](https://sssd.io/troubleshooting/basics.html), [RHEL 9 authentication and authorization](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/configuring_authentication_and_authorization_in_rhel/index)

## 11.4 Authentication with PAM

A PAM application identifies itself by a service name such as `login`, `sshd` or `sudo`. The library loads rules for that service, commonly from `/etc/pam.d/`, and calls the modules in the requested management group. A conversation callback lets the application mediate prompts and messages. Distribution packages can generate shared stacks and include them from several services. Follow those includes before reasoning about any one line. [pam.conf(5)](https://man7.org/linux/man-pages/man5/pam.d.5.html)

```mermaid
sequenceDiagram
  participant U as User
  participant L as Login program
  participant N as NSS
  participant P as PAM
  participant K as Kernel
  U->>L: Account name and authentication exchange
  L->>N: Resolve account record
  N-->>L: UID, GID, home and shell
  L->>P: Authenticate and check account eligibility
  P-->>L: Result from configured stacks
  L->>N: Resolve supplementary groups
  L->>K: Set task UID, GID and groups
  L->>P: Establish module credentials and open session
  L->>K: Execute the user program
```

The diagram shows responsibilities for one login. Services differ in process structure and call order. PAM `auth` verifies evidence and supports module credential setup. `account` can reject an authenticated account due to expiration, time restrictions or provider policy. `password` changes an authentication token. `session` opens and closes service-specific state such as accounting or a runtime environment. `pam_setcred()` manages module credentials such as tickets. The application is responsible for creating the task's Unix UID, GID and group list. [pam_setcred(3)](https://man7.org/linux/man-pages/man3/pam_setcred.3.html), [pam_unix(8)](https://man7.org/linux/man-pages/man8/pam_unix.8.html)

| Control | How to read the stack |
| --- | --- |
| `required` | Record an ordinary failure and continue. The recorded failure controls the final result. |
| `requisite` | Return immediately on ordinary failure, subject to the enclosing stack boundary. |
| `sufficient` | A success returns early if no prior required failure prevents it. Failure is generally ignored. |
| `optional` | Usually contributes only when the stack has no decisive result from other modules. |

Bracketed controls map specific return codes to actions, including jumps. `include` incorporates rules of the same management type, while `substack` confines actions such as early return to the nested stack. Evaluate each group separately. The following small local-password stack is a reading example. The implementation exercise uses it under a distinct lab service without replacing a login stack. [Linux-PAM control semantics](https://man7.org/linux/man-pages/man5/pam.d.5.html)

```text
auth     required   pam_unix.so
account  required   pam_unix.so
password required   pam_unix.so
session  required   pam_unix.so
```

The first line checks the local password. The second checks local aging and expiration. The third provides password updates when the application invokes that group. The last supplies the module's session behavior. An expired password can require a token change while an expired account can block entry. For MFA, ensure the chosen factor path must complete and verify failure of each factor independently. An earlier successful `sufficient` line can skip later lines in the same stack. Treat retry, recovery and enrollment as part of the design from [Module 4](../04-authentication/README.md). [pam_unix(8)](https://man7.org/linux/man-pages/man8/pam_unix.8.html)

OpenSSH can authenticate a key independently of PAM. On a PAM-enabled Linux build with `UsePAM yes`, PAM can support password and keyboard-interactive authentication and apply account and session processing even for public-key logins. Sudo can invoke a separate PAM service. Its policy may allow commands without a prompt or reuse a valid timestamp. Compare the exact method and service with journal entries and effective configuration when troubleshooting. Keep user-facing failure messages bounded and restrict access to logs that distinguish unknown account, wrong credential, expired account and provider outage. [Debian OpenSSH configuration](https://manpages.debian.org/bookworm/openssh-server/sshd_config.5.en.html), [sudoers(5)](https://manpages.debian.org/bookworm/sudo/sudoers.5.en.html)

## 11.5 DAC and filesystem permissions

When Ada runs `cat`, it opens a path for reading. The virtual filesystem resolves the path to a filesystem object using the task's root, mount namespace and current directory as applicable. Every directory on the resolved path needs search permission. A regular file's read bit allows reading bytes. A directory's read bit allows listing names, its execute bit allows looking up a known name, and write with search generally allows changing directory entries. Unlinking a file is primarily a parent-directory operation, with sticky-bit, mount, file attribute and MAC restrictions among the additional checks. [path_resolution(7)](https://man7.org/linux/man-pages/man7/path_resolution.7.html), [open(2)](https://man7.org/linux/man-pages/man2/open.2.html)

```mermaid
flowchart TD
  A["openat requests read access"] --> B["Resolve mounts, path components and links"]
  B --> C{"Search permitted on each directory?"}
  C -->|No| X["Fail with an error"]
  C -->|Yes| D{"Target DAC allows read or capability applies?"}
  D -->|No| X
  D -->|Yes| E{"Other applicable checks allow the operation?"}
  E -->|No| X
  E -->|Yes| F["Return a file descriptor"]
```

The diagram is a decision model. LSM hooks and filesystem checks also act during traversal and at other points. For basic DAC without overriding privilege, compare the task's FSUID to the file owner first. Otherwise use the group bits if FSGID or a supplementary group matches the file GID. Use the other bits only if neither class matched. Each matching class must supply the entire requested mode. An owner does not fall through to a more generous other class. [path_resolution(7)](https://man7.org/linux/man-pages/man7/path_resolution.7.html), [Kernel credentials](https://docs.kernel.org/security/credentials.html)

Each octal digit adds read (4), write (2) and execute or search (1). File mode `0640` gives the owner read and write, the group read, and others no access. Directory mode `0750` adds owner and group search. File `0640` beneath directory `0740` still fails for a group reader because the group cannot traverse. Use `chmod` to change mode, `chown` to change ownership and `chgrp` to change the group under applicable permissions. Inspect the actual path with `namei -l` and numeric ownership with `stat`. [DAC exercise](IMPLEMENTATION.md#5-trace-dac-through-a-directory)

For creation without a default ACL, the requested mode is filtered by the **umask**. A request for `0666` under umask `0027` creates a `0640` file. A request for `0777` creates a `0750` directory. Ordinary mode bits do not propagate from the parent. A setgid directory makes new children inherit its group on Linux and new subdirectories inherit setgid. A sticky directory such as `/tmp` restricts removal and rename to the entry owner, directory owner or an appropriately privileged task, even where the directory allows writes. On eligible executables, setuid and setgid request changes to effective IDs during execution. [umask(2)](https://man7.org/linux/man-pages/man2/umask.2.html), [execve(2)](https://man7.org/linux/man-pages/man2/execve.2.html)

Symlinks redirect lookup. Ordinary Linux symlink mode bits are ignored. Target permissions and the actual traversed directories matter, while link ownership and kernel link restrictions can matter in sticky directories. Operations can follow the last link or act on the link itself. Use the actual open result to decide whether an operation succeeded. A preceding `access()` check can use different IDs and the path can change before open. An already open descriptor usually retains its granted read access across a chmod or group-directory update, subject to later operation-specific checks. [path_resolution(7)](https://man7.org/linux/man-pages/man7/path_resolution.7.html), [access(2)](https://man7.org/linux/man-pages/man2/access.2.html), [open(2)](https://man7.org/linux/man-pages/man2/open.2.html)

## 11.6 POSIX access control lists

A single owning group cannot express a one-user exception without changing the group model. An **access ACL** adds named user or group entries to an object. On a supported Linux filesystem, `getfacl` shows the ACL and `setfacl` changes it. A directory can also carry a **default ACL** for new children. This mechanism is commonly called a POSIX ACL after the withdrawn POSIX.1e draft. Check the actual filesystem and protocol before applying these rules to network storage. [acl(5)](https://man7.org/linux/man-pages/man5/acl.5.html)

For ordinary filesystem access without an applicable privilege override:

1. If the task matches the owner, use the owner entry.
2. Otherwise, if it matches a named user entry, intersect that entry with the mask and decide.
3. Otherwise, check the owning group and named group entries against the task's filesystem GID and supplementary GIDs. If any group matches, one matching entry must contain the full requested permission set and the mask must permit it. Separate matching group entries do not combine into a single grant for a composite access check.
4. If neither user nor group matched, use the other entry.

A failed matching class ends the ACL decision. A named user entry of `rw-` under mask `r--` grants read only. The ACL mask limits the owning group and all named user and group entries. The owner and other entries are outside the mask. With an extended ACL, the group mode bits shown by `ls -l` report the mask, and `chmod g=...` changes that mask. A mask reduction can silently narrow several grants. Compare the recorded permissions with the effective permissions in `getfacl`. [ACL evaluation and mode correspondence](https://man7.org/linux/man-pages/man5/acl.5.html)

When a parent has a default ACL, Linux initializes the new object's access ACL from it and removes permissions excluded by the requested mode. The ordinary umask calculation is replaced by this path. New subdirectories also inherit the default ACL. Existing children and a file renamed into the directory keep their ACLs. To debug a surprising result, check search rights on the parents first, then the actual task groups, matching entry, mask, creation mode, filesystem support and LSM state. [ACL exercise](IMPLEMENTATION.md#6-measure-an-acl-mask-and-inheritance)

## 11.7 Privilege delegation and capabilities

A developer may need one operational action, such as checking a root-owned report, without receiving a general root login. Sudo evaluates who is invoking it, on which host, which command and arguments they request, and who they want to run it as. The default sudoers plugin reads policy such as `/etc/sudoers` and any included files under `/etc/sudoers.d/`. Edit with `visudo` and verify the full configuration including includes. The run-as user and optional group determine the command's target identity. Sudo normally authenticates the invoking user when required, subject to policy options. [sudoers(5)](https://manpages.debian.org/bookworm/sudo/sudoers.5.en.html)

```mermaid
flowchart LR
  A["Developer with existing task credentials"] --> B["sudo resolves caller and requested Runas identity"]
  B --> C{"sudoers permits exact request?"}
  C -->|No| D["Reject and log per policy"]
  C -->|Yes| E["Apply authentication and environment policy"]
  E --> F["Start command with target credentials"]
  F --> G["Kernel checks each operation under those credentials"]
```

A full path without an argument restriction typically allows arbitrary arguments. An explicit `""` means no arguments. Review executable ownership, input files, configurable plugins, child commands and environment. `env_reset` and an explicit environment allowlist reduce mutable inputs. `SETENV` or authorized `sudo -E` can expand them. `NOPASSWD` removes a step that can otherwise require a prompt. If a user or service is compromised, it leaves the scoped command immediately usable. Prefer a fixed operation under a dedicated target account with a managed execution environment. Use `sudo -l` to inspect policy and test a neighboring denied request. [sudo lab](IMPLEMENTATION.md#7-delegate-a-single-sudo-command), [sudoers(5)](https://manpages.debian.org/bookworm/sudo/sudoers.5.en.html)

Setuid executables request an effective UID change to the file owner when executed. This can give a reviewed program, such as a distribution's password change utility, authority to perform one controlled update. The program must enforce its own policy and safely handle caller-controlled state. Linux ignores setuid and setgid bits on scripts. On a `nosuid` mount or under `no_new_privs`, eligible privilege gains from set-ID bits or file capabilities are suppressed. Tracing also affects these transitions. [execve(2)](https://man7.org/linux/man-pages/man2/execve.2.html), [Kernel no_new_privs](https://docs.kernel.org/userspace-api/no_new_privs.html)

Capabilities divide traditional superuser authority into privileges checked by particular kernel operations. `CAP_NET_BIND_SERVICE` allows binding Internet ports below the network namespace's unprivileged threshold. `CAP_DAC_OVERRIDE` can bypass many ordinary file permission checks. `CAP_SETUID` and `CAP_SETGID` enable authorized identity changes within their scope. `CAP_SYS_ADMIN` covers many unrelated operations and makes a poor default grant. Capabilities are scoped by the relevant user namespace and kernel operation. They can still be constrained by MAC. [capabilities(7)](https://man7.org/linux/man-pages/man7/capabilities.7.html)

| Set | Role |
| --- | --- |
| Permitted | Capabilities this thread may make effective under the capability rules. |
| Effective | Capabilities currently used for kernel checks. |
| Inheritable | Participates in the file-inheritable path across exec. |
| Bounding | Masks additions from a file's permitted set and constrains adding to inheritable. Removing a bit does not by itself clear current permitted, effective or preexisting inheritable copies. |
| Ambient | Capabilities preserved across ordinary exec, constrained to the intersection of permitted and inheritable. Privileged file execution clears ambient capabilities. |

File capabilities are security extended attributes with permitted and inheritable masks and an effective flag. In the ordinary non-root exec calculation, new permitted combines old inheritable intersected with file inheritable, file permitted intersected with old bounding, and surviving ambient. The file effective flag selects the resulting permitted set for effective use, otherwise the effective set is the surviving ambient set. Root and securebits add special cases. Verify with `getcap`, `capsh --print` and `/proc/PID/status`. To drop privileges, remove unused groups and usable capability sets, set the intended IDs and ensure later exec cannot regain authority. Check the final worker and what it can do. Where suitable, let an already authorized manager open a socket and pass the descriptor so the application needs no bind privilege. [capabilities(7)](https://man7.org/linux/man-pages/man7/capabilities.7.html), [systemd.socket](https://www.freedesktop.org/software/systemd/man/latest/systemd.socket.html)

## 11.8 Mandatory access control with SELinux and AppArmor

A service can legitimately read files that other programs running under the same UID should never touch. DAC uses the UID and grants attached to the object. MAC adds a policy tied to the program or domain and the operation. It can also limit what a privileged service does with files, sockets and other kernel objects. In Module 6 terms, MAC is an independent constraint. [RHEL 9 SELinux guide](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/using_selinux/index), [Ubuntu AppArmor guide](https://ubuntu.com/server/docs/how-to/security/apparmor/)

```mermaid
flowchart TD
  A["Web service opens export file"] --> B["DAC: file and parent permissions admit service"]
  B --> C{"MAC: domain or profile allows requested access?"}
  C -->|"Yes, and other checks pass"| D["File descriptor returned"]
  C -->|"No, enforcing"| E["Access denied"]
  E --> F["Denial may appear in security audit records"]
  C -->|"Would deny, permissive or complain as applicable"| G["Policy diagnostic; other checks still apply"]
```

### SELinux

A **subject** acts, usually a process. An **object** receives the operation, such as a file or socket. SELinux associates security contexts with both. Context fields are SELinux user, role, type and a level or range when applicable. SELinux users and roles come from SELinux policy and login mappings. A process type is often called its **domain**. File contexts commonly persist in security attributes, though filesystem and mount policy can supply labels in other ways. Type Enforcement decides whether a source domain has a permission on a target type and object class. Other constraints, including roles for domain entry and MLS or MCS levels and categories where configured, can further restrict access. [RHEL 9 SELinux contexts and policy](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/using_selinux/getting-started-with-selinux_using-selinux)

For example, an Apache process in `httpd_t` opens a static file. An applicable policy may allow reading `httpd_sys_content_t` files. Moving a file from an administrator's home can preserve a different label, even when mode and ownership allow reading. A typical denial records source context, target context, target class and requested permission in an **Access Vector Cache (AVC)** event. The kernel rejects the operation in enforcing mode. Some denials are suppressed by policy and a failure during DAC can occur before an expected AVC. Absence of an AVC alone cannot establish that policy allowed access. [RHEL 9 SELinux troubleshooting](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/using_selinux/troubleshooting-problems-related-to-selinux_using-selinux)

1. Reproduce with an authorized test request and note host, time, process and path. Check `getenforce`, `ps -eZ`, `ls -Zd` and ordinary traversal permissions.
2. Read matching `ausearch -m AVC,USER_AVC -ts recent` records. Compare source and target types, class and operation to the service's intended access.
3. Compare the actual label to policy's expected label with `matchpathcon` or preview changes with `restorecon -n -v`. For a deliberate custom content path, define the intended file-context rule using `semanage fcontext`, then apply it with `restorecon`. A one-off label edit can be undone during relabeling.
4. If labels are correct, check the documented service policy and its **booleans**, which turn conditional rules on or off. A boolean can widen policy for more instances than the one reporting the error. Review its scope and use a narrow rule only after identifying the intended effect. Repeat a positive and a negative request.

An exec can enter a different domain when policy selects or permits a transition, the executable has the expected type and the required transition and entrypoint permissions hold. Check the running process context to verify the transition. Enforcing mode blocks policy-denied operations. Permissive mode generally records would-be denials without enforcing those denies. Disabled mode leaves SELinux inactive. Diagnosis above works with enforcing mode in place. A generated allow rule based solely on a denial can authorize accidental behavior. [RHEL 9 SELinux guide](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/using_selinux/index)

### AppArmor

An AppArmor **profile** confines tasks. Profiles commonly attach at execution using executable attachment patterns or can be selected through an explicit transition or launcher. File policy typically matches path patterns and operation permissions. Rules can also restrict capabilities and network operations where supported by the installed parser and kernel feature ABI. A capability rule in a profile cannot add a capability to the task. An application can also run unconfined if no policy attaches, so confirm both the loaded profile and the task's actual label. [Ubuntu AppArmor guide](https://ubuntu.com/server/docs/how-to/security/apparmor/)

Consider a report reader whose profile permits reads beneath `/srv/records/public/`. If a report is relocated to `/srv/archive/` and the service follows it, DAC can still permit the read while AppArmor rejects the new path. Inspect `aa-status`, `/proc/PID/attr/current` where available, and journal or audit entries for profile, operation, path and requested and denied masks. Test how the application actually reaches the resource, including mounts and path aliases. Extend only the intended path allowance or place the file in the supported location, then rerun positive and negative requests.

Enforce mode applies restrictions. Complain mode generally reports missing permissions while allowing them, with explicit deny rules still enforced. Log availability and rule syntax depend on the distribution, policy and kernel feature set. Prefer a purpose-built test profile over changing a production profile's mode during diagnosis. [Ubuntu AppArmor guide](https://ubuntu.com/server/docs/how-to/security/apparmor/)

| Question | SELinux | AppArmor |
| --- | --- | --- |
| What binds a file rule to an object? | Object type and class. A rename on the same filesystem usually preserves the inode label. | Path mediation under the task's profile. A path change can change the decision. |
| How do you identify confinement? | Inspect the process security context and domain. | Inspect the attached profile and execution transition. |
| What must deployment maintain? | Correct labeling, supported transitions, conditional policy and distribution policy packages. | Correct attachment and policy for actual runtime paths, operations and supported features. |
| How do you validate a change? | Compare actual and expected context, reproduce under the intended domain and inspect AVCs. | Verify profile attachment, reproduce allowed and denied paths and inspect profile audit events. |

## 11.9 Process identity and credential propagation

Linux associates credentials with tasks. The kernel represents credentials as reference-counted objects and replaces them on changes. A child created with `fork()` inherits the parent's credentials. `clone()` can create a task with different sharing or namespace properties. `execve()` replaces the program image in the existing process. Ordinary execution preserves real IDs and supplementary groups while recomputing the saved IDs from effective IDs and applying capability rules. A set-ID executable, file capabilities or MAC transition can change the resulting authority. [Kernel credentials](https://docs.kernel.org/security/credentials.html), [execve(2)](https://man7.org/linux/man-pages/man2/execve.2.html)

```mermaid
flowchart LR
  A["Login admits Ada"] --> B["Launcher sets Ada's UID, GID and supplementary GIDs"]
  B --> C["Shell with Ada's credentials"]
  C -->|fork| D["Child inherits credentials"]
  D -->|execve| E["New program image; apply exec credential rules"]
  E -->|"openat(R7)"| F["Kernel checks live task credentials against R7"]
```

Kernel credentials are per thread. POSIX applications expect process-wide UID and GID changes. The glibc NPTL credential-changing wrappers coordinate changes across threads. Inspect `/proc/PID/task/TID/status` if debugging individual threads. The four `Uid` and `Gid` columns in `/proc/PID/status` are real, effective, saved and filesystem IDs. `Groups`, the `Cap*` fields, `NoNewPrivs` and `Seccomp` show further state. Inspection is a snapshot and can be limited by procfs and security policy. [setuid(2)](https://man7.org/linux/man-pages/man2/setuid.2.html), [proc_pid_status(5)](https://man7.org/linux/man-pages/man5/proc_pid_status.5.html)

A login session can track a terminal, connection, audit login identity or workload under a session manager. It has a different lifetime from any task credential. Children can keep their group list after provider state changes and can outlive the connection depending on how they are managed. Logout or `execve()` alone cannot reliably replace old groups throughout a process tree. Identify the actual descendants, service jobs and live resource handles when stopping access. [Module 8 revocation model](../08-revocation/README.md)

## 11.10 Service identity and workload IAM

Running a service as root grants authority well beyond its inputs and outputs. For an export worker, give each workload a distinct account and use numeric ownership to grant read access to the staging input and write access to its output directory. Reserve executable and unit ownership for administrators. The service has no interactive password requirement. A locked password and non-login shell limit some entry paths. Other launchers can still start the workload under that UID.

```mermaid
flowchart LR
  A["Administrator installs unit and owns executable"] --> B["systemd resolves User and Group"]
  B --> C["Starts worker with configured groups and capability restrictions"]
  C --> D["Mount restrictions limit visible and writable paths"]
  D --> E["Kernel checks worker access to input and state directory"]
  E --> F["Worker reads staged data and writes only its output"]
```

In a system service, `User=` and `Group=` establish the execution identity. Supplementary groups normally come from the account database and `SupplementaryGroups=` can add grants. `DynamicUser=` can assign a transient UID/GID. Use managed `StateDirectory=`, `CacheDirectory=` and `LogsDirectory=` paths where appropriate so arbitrary persistent ownership does not expose data after UID recycling. A static account fits services with durable ownership contracts across hosts. A dynamic account fits a unit that can keep storage within the manager's controlled directories. [systemd.exec](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html)

Use an empty `CapabilityBoundingSet=` and `AmbientCapabilities=` for a worker with no capability requirement. `NoNewPrivileges=yes` prevents the process and descendants from gaining privilege through exec. `ProtectSystem=strict` uses a read-only filesystem view with defined exceptions, and `ProtectHome=yes` hides home paths. `ReadWritePaths=` or systemd-managed state directories can create narrow writable areas, subject to underlying DAC and other policy. Sandbox support depends on the unit manager, kernel and namespace availability. `systemd-analyze security` can help review configuration. Test the actual read, denied write, and allowed state write under the unit. [systemd.exec](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html), [Restricted service exercise](IMPLEMENTATION.md#12-run-a-restricted-systemd-service)

With socket activation, systemd can open a listener and pass it to a compatible service. For a Unix socket, restrict socket placement, ownership and mode and use peer credentials where the protocol requires local caller attribution. A read-only directory view alone does not block connecting to a socket visible within it. For remote peers, use independently authenticated workload identity and service policy, as in [Module 10](../10-capstones/README.md#blueprint-c-zero-trust-cloud-microservices--autonomous-ai-agent-mesh). A local UID expresses host-local authority. [systemd.exec](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html), [systemd.socket](https://www.freedesktop.org/software/systemd/man/latest/systemd.socket.html)

## 11.11 Namespaces and container identity

A container is a set of processes using the host kernel. Each namespace isolates a view of a specific resource. The OCI runtime configuration can request these namespaces, numeric process IDs, supplementary GIDs, capability sets and restrictions. Verify runtime defaults on the host, including whether a user namespace was actually created. [OCI Linux configuration v1.2.1](https://github.com/opencontainers/runtime-spec/blob/v1.2.1/config-linux.md), [namespaces(7)](https://man7.org/linux/man-pages/man7/namespaces.7.html)

| Namespace | View or scope |
| --- | --- |
| User | UID/GID mapping and scope of certain capabilities |
| PID | Visible process IDs and the namespace's PID 1 |
| Mount | Mount table and visible filesystem paths |
| Network | Interfaces, routing and socket port space |
| IPC | System V IPC and POSIX message queues |
| UTS | Hostname and NIS domain name |
| Cgroup | Relative view of cgroup paths, separate from resource limits applied by cgroup controllers |

Read `/proc/PID/uid_map` and `gid_map`. A mapping row gives the first ID in the namespace, the corresponding first ID in the outer view for the usual parent-side inspection, and the range length. The interpretation of the second column is relative to the relationship between the reader and target namespaces. `0 100000 65536` in a parent-side view maps container UID 0 to host UID 100000 and container UID 1001 to host UID 101001 when the parent is the initial namespace. [user_namespaces(7)](https://man7.org/linux/man-pages/man7/user_namespaces.7.html)

```mermaid
flowchart LR
  A["Container process sees UID 0"] --> B["User namespace maps UID 0 to host UID 100000"]
  B --> C["Bind mount exposes a host inode owned by host UID 0"]
  C --> D["Host-side ownership and relevant privilege checks"]
  D --> E["Mode 0600 denies the mapped process in this example"]
```

The example assumes an ordinary bind mount, no supplementary grant and no capability effective for overriding DAC on that host inode. Idmapped mounts can change ownership interpretation and must be inspected separately. Without user mapping, container UID 0 can be host UID 0 while still subject to reduced capabilities and other confinement. Host bind mounts, devices and runtime sockets expose interfaces through which a workload may exercise substantial host authority. Inspect mounts, mappings and grants together. [user_namespaces(7)](https://man7.org/linux/man-pages/man7/user_namespaces.7.html), [OCI Linux configuration v1.2.1](https://github.com/opencontainers/runtime-spec/blob/v1.2.1/config-linux.md)

Docker rootless mode runs the daemon and containers without host root authority, using user namespaces. Helpers can use `/etc/subuid` and `/etc/subgid` allocations to map additional IDs. These files authorize subordinate ranges for a user. They do not describe the effective mapping of each running container. Docker daemon-level user namespace remapping is another deployment model in which the daemon can still run as root. Limit writable mounts, reduce capability sets, use seccomp to restrict syscall availability, and apply SELinux or AppArmor container policy where supported. Cgroup controls can limit memory, CPU and process counts. These layers share the host kernel, so use a separate VM boundary when the workload requires a separate kernel. [Docker rootless mode](https://docs.docker.com/engine/security/rootless/), [Kernel seccomp filter](https://docs.kernel.org/userspace-api/seccomp_filter.html), [Kernel cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)

## 11.12 Enterprise Linux IAM

Consider a fleet of records hosts joined to an enterprise domain. Human Resources owns employment state, the identity team owns directory accounts and the platform team owns the mapping from directory groups to host admission, file access and sudo. LDAP is a directory access protocol. Active Directory supplies directory and domain services, including Kerberos. Kerberos can authenticate users or services to an acceptor such as an SSH server using GSSAPI when configured. Hosts need working name resolution, time synchronization, trusted directory transport and managed join credentials. SSSD or Winbind presents the chosen account mapping locally. [RHEL 9 AD integration](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/integrating_rhel_systems_directly_with_windows_active_directory/index), [Module 4 protocol background](../04-authentication/README.md#44-legacy--air-gapped-authn)

```mermaid
flowchart LR
  A["HR lifecycle event"] --> B["Provisioning and review workflow"]
  B --> C["Directory identity and approved groups"]
  C --> D["SSSD: account, groups and admission"]
  C --> E["SSH issuer checks eligibility and MFA"]
  E --> F["Short-lived user certificate"]
  F --> G["sshd verifies certificate and principal"]
  D --> G
  G --> H["Host credentials with numeric UID and groups"]
  H --> I["Filesystem and MAC policy"]
  H --> J["sudo evaluates separate command grant"]
```

1. **Onboard.** Bind Ada's canonical employee ID to a domain account. Allocate stable POSIX IDs or adopt a consistent SID mapping. Approve `records-login` for target hosts and `records-readers` for staged inputs. A separate owner approves any operator grant. Validate the account and group lookup on a reference host and compare numeric IDs where storage is shared.
2. **Authenticate and admit.** Ada proves key possession to `sshd`. A stand-alone key needs authorization by a configured source such as `authorized_keys` or `AuthorizedKeysCommand`. In this example, an issuer verifies MFA and grants a short-lived user certificate. The host checks the trusted CA, valid interval and authorized principal, then applies admission policy, including PAM account policy where configured. With an on-host MFA design, validate the actual `AuthenticationMethods` chain, for example `publickey,keyboard-interactive:pam` on a compatible Linux build with a stack that enforces a distinct factor. [OpenSSH configuration](https://man.openbsd.org/sshd_config), [Linux PAM options for OpenSSH](https://manpages.debian.org/bookworm/openssh-server/sshd_config.5.en.html)
3. **Assign and review actual authority.** Confirm the new shell carries the intended supplementary GIDs and can read only the permitted files. Manage sudo rules in reviewed local configuration or a supported central sudo provider. Test exact arguments and positive and negative actions from the account. Inventory local exceptions, direct keys, group expansion, service accounts and unmanaged copies during access review. [RHEL 9 authentication and authorization](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/configuring_authentication_and_authorization_in_rhel/index)
4. **Offboard.** Disable the directory account, remove membership and sudo grants, stop certificate issuance and deploy applicable SSH revocation or principal restrictions. OpenSSH `RevokedKeys` can use a key revocation list. Check newer requests on online and disconnected hosts. Terminate identified existing SSH sessions, persistent multiplexed connections and descendant jobs under the incident procedure. Invalidate provider caches using the supported mechanism and account for unreachable hosts. Remove local credentials and rotate shared material if exposure warrants it. [OpenSSH configuration](https://man.openbsd.org/sshd_config), [SSSD troubleshooting](https://sssd.io/troubleshooting/basics.html)

Certificate expiry and key removal affect future authentication. Older sessions and cached Unix groups can remain active until separately withdrawn. Password locking alone affects password use. It leaves other possible methods, jobs and already open files to their own controls. Test time from the authoritative leaver event to last successful login, last privileged command and last protected effect, including offline hosts. Specify who contains unreachable hosts and when an exception can be closed. [Module 8](../08-revocation/README.md), [Module 9](../09-governance/README.md)

## 11.13 Auditing and security operations

The Linux Audit Framework can record selected kernel and user-space events. `auditd` collects records for storage, and `auditctl` manages kernel audit configuration when permitted. Authentication, sudo and service logs can also reach the journal or separate files. Distribution and configuration determine whether messages appear in `journalctl`, files such as `/var/log/auth.log` or `/var/log/secure`, or forwarded storage. A normal file read produces useful evidence only when captured by a relevant audit rule or another observed path. [auditctl(8)](https://man7.org/linux/man-pages/man8/auditctl.8.html), [RHEL 9 system auditing](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/security_hardening/auditing-the-system_security-hardening)

| Investigation question | Evidence to collect |
| --- | --- |
| Who entered, when, and by which method? | SSH or PAM result and host time, session identifiers, source address and key or certificate identifiers when recorded. Track failed logins and account restrictions separately. |
| Who requested escalation and what ran? | Sudo policy logs, optional I/O logs under an approved retention policy, and an audit execution event. Check the invoking account, run-as identity, command and arguments. |
| Who actually operated on R7? | Correlate audit event records by timestamp and serial on the same host. Compare audit login UID (`auid`), real, effective and filesystem IDs where recorded, executable, path, inode, result and syscall. |
| Why was the operation denied? | Inspect path and mount visibility, DAC, ACLs and task groups first. Compare matching SELinux AVC or AppArmor denial data when available. A syscall result alone usually does not identify the failed layer. |
| What changed around the event? | Directory lifecycle history, local account changes, sudo policy deployments and file owner/mode/ACL changes. Find unexpected UID 0 entries in a targeted inventory that includes directory sources where appropriate. |

The audit login UID can retain the original login identity across an effective identity change if the login path initialized it. Services can have an unset login UID. An audit record proves what the host recorded, subject to coverage and log integrity. It cannot establish who controlled a stolen authenticator or reconstruct decisions that were never captured. Preserve raw numeric IDs, boot or host context and the contemporaneous ID mapping before files or accounts change. Monitor lost events and backlog, synchronize clocks, restrict log access and forward evidence to protected storage. Command and session logs can contain sensitive data. Apply an explicit collection and retention policy. [ausearch(8)](https://man7.org/linux/man-pages/man8/ausearch.8.html), [Module 9 audit contract](../09-governance/IMPLEMENTATION.md#audit-verification-contract)

## 11.14 Integrated access decision walkthroughs

Use the same R7 fixture throughout. Assume a local ACL-capable filesystem, ordinary mounts unless stated, enforcing MAC where specified and narrowly scoped audit collection. Statements about evidence below identify records to seek when collection is enabled. The [implementation exercises](IMPLEMENTATION.md) include a path-permission variation and an active-versus-fresh credential comparison.

### 1. A normal user reads a protected file

1. **Principal and entry.** Local user Ada is resolved in local account files via NSS. A console login verifies her password through PAM and passes account policy.
2. **Credentials and request.** Ada's child process has filesystem UID 1101 and no reader group. It requests `openat` for read on `/srv/records/R7`, owned by UID 0 and GID 2100 with mode `0640`. Assume searchable parents, no override capability and no extended ACL.
3. **Decision.** The virtual filesystem selects other permissions on the inode, finds no read bit and returns `EACCES`. Successful authentication only admitted the session.
4. **Evidence and withdrawal.** Compare host login logs, process credentials and a configured failed syscall event. Making the parents unsearchable would also deny even before reaching the inode. Removing an account alone cannot invalidate a descriptor already held by another authorized process.

### 2. A supplementary group allows a read

1. **Principal and entry.** Local user Ada logs in with the same password path after approval adds her to `records-readers` in the local group database.
2. **Credentials and request.** A fresh shell's supplementary list now includes 2100. Its child requests the same file with unchanged owner, group and mode.
3. **Decision.** The kernel matches GID 2100 and allows the open if the remaining checks pass. Compare an older shell that never acquired the group. It remains denied.
4. **Evidence and withdrawal.** Compare both shells' `Groups` lines with a targeted lookup and the scoped event when available. After removal, test a fresh login and stop sessions or processes that retain GID 2100. A group lookup describes the source entry. The syscall uses its running credentials.

### 3. A process executes a setuid program

1. **Principal and entry.** A locally authenticated developer runs a reviewed lab helper owned by a dedicated non-root service UID 1200.
2. **Credentials and request.** The developer starts with real and effective UID 1101. The request is exec of that executable inode, which has mode `4755`, on a mount that permits set-ID and without `no_new_privs` or tracing.
3. **Decision.** After execution checks, the kernel sets effective and saved UID to 1200. Real UID and supplementary groups remain. A subsequent file open is checked separately under the new credentials.
4. **Evidence and withdrawal.** Compare the helper's reported IDs and matching audit execution data. Clearing the bit affects later execs. Stop relevant running copies to withdraw authority already acquired. See the [reviewed lab helper](IMPLEMENTATION.md#8-inspect-capabilities-and-exec-transitions).

### 4. A developer invokes sudo

1. **Principal and entry.** Ada's local account has an authenticated session. Sudo resolves her and applies its own policy and, if required, PAM authentication or timestamp rules.
2. **Credentials and request.** Her unprivileged process asks to run one approved command as the report service account. Sudo checks the invoking identity, host, run-as and command line.
3. **Decision.** Sudo launches the permitted command with the service UID and configured group context. The kernel mediates its file access. An added argument outside the rule is denied by sudo before that execution.
4. **Evidence and withdrawal.** Correlate sudo logs with the executed command and audit IDs. Removing the policy blocks subsequent requests once observed, even if the authentication timestamp is valid. Track and stop any already running work separately.

### 5. SELinux denies a DAC-permitted open

1. **Principal and entry.** The service manager starts Apache under its configured system account. There is no human authentication for the service start itself. SELinux places the worker in the policy's `httpd_t` domain.
2. **Credentials and request.** The worker's numeric identity can traverse the directories and read the file by mode. The file has an unexpected home-directory type after a move.
3. **Decision.** On a policy that denies this type to `httpd_t`, the LSM blocks the open despite the DAC grant. Compare the same request after an authorized label correction to the intended web-content type.
4. **Evidence and withdrawal.** Correlate AVC source and target contexts and path records. Review future open and use behavior after a policy change and stop workers holding sensitive data or handles if immediate containment is required.

### 6. A systemd service opens a restricted directory

1. **Principal and entry.** A system unit names a dedicated local account. Systemd resolves it and starts the worker with configured groups and no capabilities. No password is involved.
2. **Credentials and request.** The worker reads a group-readable R7 input and attempts to create a result in two locations. `ProtectSystem=strict` makes the input tree read-only in its mount view, and `StateDirectory=` supplies a writable output path.
3. **Decision.** The kernel allows the input read and output create in the state directory under its DAC permissions. It rejects the write in the read-only view even if a directory's mode would otherwise permit it. MAC can add restrictions.
4. **Evidence and withdrawal.** Check the unit journal, process groups and mount view, and the resulting file. Stop the service, remove or narrow the grant, restart under the new policy and verify. A unit-file edit alone does not retrofit an existing process.

### 7. Container root tries to open a host file

1. **Principal and entry.** An authorized operator starts an OCI workload with a user mapping. The runtime config determines the container's numeric identity. The file open has no human authentication step.
2. **Credentials and request.** Inside, the caller sees UID 0. In the host view it maps to UID 100000. The operator exposed a host UID 0 file by an ordinary read-only bind mount. Its mode is `0600`.
3. **Decision.** For an unmapped owner relative to the child namespace and no applicable host capability override, the kernel denies the read. The read-only mount addresses writes. DAC decides this failed read.
4. **Evidence and withdrawal.** Inspect mappings, mount options, process IDs and host audit records if captured. Remove the mount from runtime configuration and recreate the workload to remove that path. Check for existing descriptors and copies when containing exposure.

### 8. An employee loses enterprise access

1. **Principal and entry.** SSSD previously resolved Ada from Active Directory and the SSH host accepted her certificate and account policy. The established shell holds numeric groups from that login.
2. **Credentials and request.** After deprovisioning, compare a new connection to an old shell that requests R7. The new connection uses current admission facts and key policy when available. The shell uses its retained groups and any existing descriptors.
3. **Decision.** An online host with current policy rejects the new login. The old shell may still read until independently contained. An offline host may observe a different result under its cache and certificate rules.
4. **Evidence and withdrawal.** Correlate source leaver revision, host policy and refresh evidence, SSH results and process termination. Probe both new and existing access and record the elapsed time and residual exposure. A directory acknowledgement proves a source change. Closure requires evidence at the host effect boundary.

[Implementation reference](IMPLEMENTATION.md) · [Evidence and review notes](RESEARCH.md) · [Master index](../README.md)

[Continue to Module 12](../12-qubes-os/README.md)
