---
title: "Linux IAM implementation and verification exercises"
asd_ste_reference: "Issue 9 (January 2025), inherited from the IAM guide for plain-language guidance"
---

# Linux IAM implementation and verification exercises

[Module 11](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

The exercises use an R7 test file and two distinct accounts. **Observe** commands inspect state. Read their output locally because account names, process arguments and logs can be sensitive. **Changes** commands are for a fresh, snapshot-backed disposable Linux VM under your control. Use synthetic data, a console and a separate administrator account. Work through the blocks in order in a Bash terminal. Stop on unexpected output and scope negative tests to the named fixtures. Use a fresh VM or restore the snapshot before repeating setup.

Use a glibc-based distribution with GNU coreutils, shadow tools, util-linux and procps. Install the distribution packages that provide `sudo`, `acl`, libcap tools, a C compiler and libc headers, systemd and the Linux Audit userspace tools for their respective exercises. Commands assume `/usr/bin/id`, `/usr/bin/cat` and `/usr/bin/nologin` on a merged-`/usr` system. On hosts with `nologin` elsewhere, substitute `command -v nologin` output. Record package versions and the VM profile. Check the [validation record](RESEARCH.md#execution-evidence) for execution performed during authoring.

## 1. Inspect account names and numeric IDs

**Objective and prerequisites.** Compare a current unprivileged task with its account record. Use a regular shell on Linux with glibc and the utilities above.

```bash
id
whoami
groups
getent passwd "$(id -u)"
getent group "$(id -g)"
stat -c 'uid=%u gid=%g mode=%a name=%n' /etc/passwd
ls -ln /etc/passwd
ps -p "$$" -o pid,ruid,euid,rgid,egid,args
```

**Expected and verify.** The account record's UID should match the numeric UID used for its lookup. Compare `groups` to `id` and the real and effective columns in `ps`. An unregistered ID can lack a corresponding name. `stat` and `ls -ln` report the file's owner and group, which are separate from the task's IDs.

**Mechanism and security.** `getent` uses NSS. The inspection of the task uses kernel state, with display names resolved separately. Use numeric identifiers when investigating ambiguity across hosts. **Cleanup.** None. These commands observe state.

## 2. Create a reader, a service identity and a group

**Objective and prerequisites.** Create distinct local human and workload accounts. Use the disposable VM and a working administrator `sudo`. Check that the three names, the `iamlab_ada` private group, and `/srv/iam11-lab` are unused before creating anything. A nonzero targeted `getent` result during a provider outage requires resolving the outage before proceeding.

```bash
getent passwd iamlab_ada iamlab_svc
getent group iamlab_ada iamlab_svc iamlab_readers
test ! -e /srv/iam11-lab && test ! -L /srv/iam11-lab
```

**Changes.**

```bash
sudo groupadd iamlab_readers
sudo useradd -m -U -s /bin/bash iamlab_ada
sudo groupadd -r iamlab_svc
sudo useradd -r -M -g iamlab_svc -s /usr/bin/nologin iamlab_svc
getent passwd iamlab_ada iamlab_svc
id iamlab_svc
```

**Expected and verify.** Two distinct UIDs appear. The service has its own primary GID, no created home and a non-login shell. Confirm its password state in exercise 4.

**Mechanism and security.** Shadow tools allocate local IDs and update the account databases. Allocation ranges depend on VM policy. Use a directory workflow for centrally owned records. The service shell controls some login paths and the service manager can still execute a program under the UID.

**Cleanup.** Keep the accounts through exercise 15, then follow [final cleanup](#final-cleanup).

## 3. Change supplementary membership and compare existing tasks

**Objective and prerequisites.** Show that a database update affects freshly established credentials. Use the accounts from exercise 2 and two VM terminals. The administrator uses `runuser` as a launcher, so the test is about credentials even when no Ada password has been set.

```bash
# Terminal A. Leave this shell open.
sudo runuser -u iamlab_ada -- bash --noprofile --norc
id
```

```bash
# Terminal B. Changes, followed by observation.
sudo usermod -aG iamlab_readers iamlab_ada
getent initgroups iamlab_ada
sudo runuser -u iamlab_ada -- id
```

**Expected and verify.** Terminal B shows the new reader GID for a fresh launch. Run `id` again in terminal A. Its task group list is unchanged. Keep this terminal for exercise 5 if you want the original-credential comparison.

**Mechanism and security.** A launcher loads a supplementary list into task credentials. `usermod -aG` appends to the account's configured memberships. Supplying `-G` without append replaces the supplementary assignment set. During offboarding, existing sessions and queued jobs need separate handling. [usermod(8)](https://man7.org/linux/man-pages/man8/usermod.8.html), [runuser(1)](https://man7.org/linux/man-pages/man1/runuser.1.html)

**Cleanup.** Exit terminal A after the comparison. Keep the membership for later exercises. Final account deletion removes it.

## 4. Inspect password and account state safely

**Objective and prerequisites.** Distinguish password locking from account aging. Work only with the synthetic accounts. Keep raw shadow contents and password prompts out of transcripts.

```bash
sudo passwd -S iamlab_ada
sudo passwd -S iamlab_svc
sudo chage -l iamlab_ada
```

Set a unique throwaway password interactively for exercises 7 and 9, then verify that status changes. Apply and reverse a password lock while the lab is still at the console.

```bash
# Changes.
sudo passwd iamlab_ada
sudo passwd -S iamlab_ada
sudo passwd -l iamlab_ada
sudo passwd -S iamlab_ada
sudo passwd -u iamlab_ada
sudo passwd -S iamlab_ada
```

**Expected and verify.** The password status moves from usable to locked and back. Status codes vary by tool build. Account expiration in `chage -l` is a separate field. Review that state after unlocking.

**Mechanism and security.** Shadow stores restricted verifier and aging fields. `passwd -l` changes password usability. SSH keys and active processes follow their own admission or runtime rules. [passwd(8)](https://man7.org/linux/man-pages/man8/passwd.8.html), [shadow(5)](https://man7.org/linux/man-pages/man5/shadow.5.html)

**Cleanup.** Keep only the disposable Ada password until final cleanup.

## 5. Trace DAC through a directory

**Objective and prerequisites.** Test a group-readable file with and without parent search rights. Use the reader membership from exercise 3. Run these **Changes** commands from the administrator shell.

```bash
sudo install -d -m 0755 -o root -g root /srv/iam11-lab
sudo install -d -m 2750 -o root -g iamlab_readers /srv/iam11-lab/records
sudo sh -c 'umask 027; printf "%s\n" "synthetic record R7" > /srv/iam11-lab/records/R7'
sudo chown root /srv/iam11-lab/records/R7
sudo chgrp iamlab_readers /srv/iam11-lab/records/R7
sudo chmod 0640 /srv/iam11-lab/records/R7
stat -c '%a %u:%g %n' /srv/iam11-lab/records /srv/iam11-lab/records/R7
sudo runuser -u iamlab_ada -- cat /srv/iam11-lab/records/R7
sudo chmod g-x /srv/iam11-lab/records
sudo runuser -u iamlab_ada -- cat /srv/iam11-lab/records/R7
namei -l /srv/iam11-lab/records/R7
sudo chmod g+x /srv/iam11-lab/records
sudo runuser -u iamlab_ada -- cat /srv/iam11-lab/records/R7
```

**Expected and verify.** The first and last reads print the fixture. The middle read exits nonzero with permission denied. If terminal A from exercise 3 is still open, `cat /srv/iam11-lab/records/R7` there should fail even with search restored.

**Mechanism and security.** Setgid on the parent assigns the group's ID to new children. Umask limits the requested creation mode. The kernel checks search for each directory before it checks read on R7. Audit effective permissions across the whole path. **Cleanup.** Restore group search as shown, exit terminal A, and keep the fixture for exercises 6 and 15.

## 6. Measure an ACL mask and inheritance

**Objective and prerequisites.** Grant an exception to the service account, clip it with a mask, and compare a new child with an existing object. Use exercise 5, `acl` tools and a local filesystem with ACL support. Run these **Changes** commands.

```bash
sudo setfacl -m u:iamlab_svc:--x /srv/iam11-lab/records
sudo setfacl -m u:iamlab_svc:r-- /srv/iam11-lab/records/R7
sudo runuser -u iamlab_svc -- cat /srv/iam11-lab/records/R7
sudo setfacl -m m::--- /srv/iam11-lab/records/R7
getfacl -p /srv/iam11-lab/records/R7
sudo runuser -u iamlab_svc -- cat /srv/iam11-lab/records/R7
sudo chmod g=r /srv/iam11-lab/records/R7
sudo runuser -u iamlab_svc -- cat /srv/iam11-lab/records/R7
sudo setfacl -m d:u::rwx,d:g::r-x,d:o::---,d:u:iamlab_svc:r-x /srv/iam11-lab/records
sudo sh -c 'umask 077; printf "%s\n" "new child" > /srv/iam11-lab/records/new'
getfacl -p /srv/iam11-lab/records /srv/iam11-lab/records/new
sudo runuser -u iamlab_svc -- cat /srv/iam11-lab/records/new
```

**Expected and verify.** The service reads R7, loses access under mask `---`, then regains it when chmod sets the group-class mask to read. The named entry on `new` should have effective read. The requested regular file mode excludes execute. The parent default ACL supplies the access ACL despite umask `077`. Compare R7's own unchanged access ACL.

**Mechanism and security.** A mask edit affects every masked entry. Both parent traversal and target access still apply. **Cleanup.** Keep the R7 service ACL for exercise 12. Remove the default ACL and its synthetic child.

```bash
sudo setfacl -k /srv/iam11-lab/records
sudo rm /srv/iam11-lab/records/new
```

## 7. Delegate a single sudo command

**Objective and prerequisites.** Authorize Ada to run an identity probe as the non-root service account. Use a VM with working sudo, Ada's lab password and an included `/etc/sudoers.d` directory. Verify the drop-in name is unused and keep an administrator console open.

**Changes.** Run `sudo visudo -f /etc/sudoers.d/iam11-lab` and enter this rule.

```sudoers
iamlab_ada ALL = (iamlab_svc) PASSWD: /usr/bin/id ""
```

```bash
sudo chmod 0440 /etc/sudoers.d/iam11-lab
sudo visudo -c
sudo -l -U iamlab_ada
sudo runuser -u iamlab_ada -- bash --noprofile --norc
```

In that shell run:

```bash
sudo -k
sudo -u iamlab_svc /usr/bin/id
sudo -u iamlab_svc /usr/bin/id -u
sudo -k
exit
```

**Expected and verify.** The first command requests Ada's password under ordinary sudoers defaults and reports the service identity. The explicit argument in the second request causes denial. If the requested command is denied both ways, check includes, rule syntax and the PAM/sudo log. If both requests succeed, inspect overlapping grants before continuing.

**Mechanism and security.** Sudoers permits the exact no-argument command with the run-as account. Sudo's authentication and command match are independent. The probe gets the target's task credentials. Avoid editing sudoers with a general-purpose editor. [sudoers(5)](https://manpages.debian.org/bookworm/sudo/sudoers.5.en.html), [visudo(8)](https://man7.org/linux/man-pages/man8/visudo.8.html)

**Cleanup.** Leave the rule installed only until the log exercise if continuing immediately. Otherwise remove the drop-in with `sudo rm /etc/sudoers.d/iam11-lab`, rerun `sudo visudo -c` and confirm the rule is gone with `sudo -l -U iamlab_ada`.

## 8. Inspect capabilities and exec transitions

**Objective and prerequisites.** Inspect two exec transitions using a fixed probe that only prints identity and capability fields. Use the VM, lab accounts, `cc`, `getcap`, `setcap`, `capsh`, procfs, and a local executable filesystem with xattrs and without `nosuid`. The VM policy must permit these transitions and include `CAP_NET_BIND_SERVICE` in the launcher bounding set.

```bash
capsh --print
findmnt -T /srv/iam11-lab -o TARGET,FSTYPE,OPTIONS
getcap /usr/bin/ping
```

**Changes.** Build locally, then install a root-controlled copy and use only the named test capability. The probe takes no action on files beyond reading its own status.

```bash
build_dir=$(mktemp -d)
cat > "$build_dir/ids.c" <<'C'
#include <stdio.h>
#include <string.h>

int main(void)
{
    FILE *status = fopen("/proc/self/status", "r");
    char line[4096];

    if (status == NULL) {
        perror("open self status");
        return 1;
    }

    while (fgets(line, sizeof line, status) != NULL) {
        if (strncmp(line, "Uid:", 4) == 0 ||
            strncmp(line, "Gid:", 4) == 0 ||
            strncmp(line, "Cap", 3) == 0 ||
            strncmp(line, "NoNewPrivs:", 11) == 0)
            fputs(line, stdout);
    }

    int read_failed = ferror(status);
    fclose(status);
    return read_failed ? 1 : 0;
}
C
cc -std=c11 -Wall -Wextra -o "$build_dir/ids" "$build_dir/ids.c" &&
sudo install -o root -g root -m 0755 "$build_dir/ids" /srv/iam11-lab/ids
sudo runuser -u iamlab_ada -- /srv/iam11-lab/ids
sudo setcap cap_net_bind_service=ep /srv/iam11-lab/ids
getcap /srv/iam11-lab/ids
sudo runuser -u iamlab_ada -- /srv/iam11-lab/ids
sudo runuser -u iamlab_ada -- setpriv --no-new-privs /srv/iam11-lab/ids
sudo setcap -r /srv/iam11-lab/ids
sudo chown iamlab_svc:iamlab_svc /srv/iam11-lab/ids
sudo chmod 4755 /srv/iam11-lab/ids
sudo runuser -u iamlab_ada -- /srv/iam11-lab/ids
sudo runuser -u iamlab_ada -- setpriv --no-new-privs /srv/iam11-lab/ids
```

**Expected and verify.** The ordinary probe keeps Ada's IDs. With the file capability, `CapPrm` and `CapEff` should show the `0x400` bit for `CAP_NET_BIND_SERVICE`. Decode with `capsh --decode=0000000000000400`. The `no_new_privs` run should have `NoNewPrivs: 1` and no newly acquired capability. Once the capability is removed and the file is setuid to the service, only the real UID stays Ada's in the normal setuid run. The effective, saved and filesystem IDs should show the service UID, while the setgid and supplementary state remains as before. The `no_new_privs` control retains Ada's UID. If a transition fails, inspect mount flags, effective bounding set and MAC events.

**Mechanism and security.** `execve()` applies file attributes to kernel credentials subject to runtime checks. Copying or replacing an executable can change its xattrs or mode. This exercise does not need a network listener, so the VM's low-port threshold does not affect the observation. [capabilities(7)](https://man7.org/linux/man-pages/man7/capabilities.7.html), [execve(2)](https://man7.org/linux/man-pages/man2/execve.2.html)

**Cleanup.**

```bash
sudo chmod u-s /srv/iam11-lab/ids
sudo rm /srv/iam11-lab/ids
rm -- "$build_dir/ids" "$build_dir/ids.c"
rmdir -- "$build_dir"
```

## 9. Explore PAM service stacks

**Objective and prerequisites.** Trace separate authentication and account results. Observe installed PAM stacks on a glibc VM with Linux-PAM. Use `pamtester` where packaged for the optional active probe.

```bash
for service in login sshd sudo; do
  if test -r "/etc/pam.d/$service"; then
    sed -n '1,160p' "/etc/pam.d/$service"
  fi
done
```

Follow each include or substack listed. Record where your VM checks credentials, aging and other account conditions. In a distribution with a PAM-aware `sshd`, inspect effective SSH configuration in the administrator's authorized context using `sudo sshd -T`, including `-C` connection attributes when testing `Match` rules. Unit names, includes and module paths vary.

**Changes.** On the VM only, verify `/etc/pam.d/iam11-lab` is unused. Create a new service for the probe with the same four `pam_unix.so` entries shown in [11.4](README.md#114-authentication-with-pam).

```bash
sudo install -m 0644 /dev/null /etc/pam.d/iam11-lab
sudo tee /etc/pam.d/iam11-lab >/dev/null <<'PAM'
auth     required   pam_unix.so
account  required   pam_unix.so
password required   pam_unix.so
session  required   pam_unix.so
PAM
sudo pamtester iam11-lab iamlab_ada authenticate acct_mgmt
sudo chage -E 1 iamlab_ada
sudo pamtester iam11-lab iamlab_ada authenticate acct_mgmt
sudo chage -E -1 iamlab_ada
sudo pamtester iam11-lab iamlab_ada authenticate acct_mgmt
```

**Expected and verify.** A correct lab password passes the first probe. Repeat with a wrong password and expect authentication failure. With the past expiration date, use the correct password and look for authentication success followed by account failure. Reset the expiry and retest. Skip the active probe if the VM lacks `pamtester`.

**Mechanism and security.** Each PAM management group runs separately. A verifier result can be valid while account policy blocks admission. The probe exercises two PAM calls, without launching a new shell as Ada. Never deploy a teaching stack to a real login service. **Cleanup.** Confirm the expiry is reset with `sudo chage -l iamlab_ada` and remove only `/etc/pam.d/iam11-lab` with `sudo rm`.

## 10. Explore NSS providers and lookup paths

**Objective and prerequisites.** Compare a local-files query with the configured default. Use a glibc `getent` and the lab account or a named account you are authorized to inspect.

```bash
awk '/^[[:space:]]*(passwd|group|shadow|initgroups|sudoers):/ {print}' /etc/nsswitch.conf
getent -s files passwd iamlab_ada
getent passwd iamlab_ada
getent passwd "$(id -u iamlab_ada)"
getent initgroups iamlab_ada
```

**Expected and verify.** The files and default query should map the fixture to the same UID. On an already joined lab VM, repeat targeted queries for a synthetic fully qualified domain name. It should normally be absent from `files` and present via the configured directory provider. Compare forward and reverse lookup and fresh process groups. Use the fixture's full name to avoid namespace ambiguity.

**Mechanism and security.** NSS dispatch chooses ordered sources for each database. Observed names can differ with provider availability and cache state. A lookup is not a check of password, key or login policy. Scope queries to known fixtures. **Cleanup.** None. These commands observe state.

## 11. Inspect the process credential lifecycle

**Objective and prerequisites.** Inspect a shell and its process tree using procfs and GNU procps. Run the following in an unprivileged Bash terminal. The only state created is a temporary child process.

```bash
sleep 60 &
child_pid=$!
ps -p "$$,$child_pid" -o pid,ppid,ruid,euid,rgid,egid,args
for process in "$$" "$child_pid"; do
  sed -nE '/^(Uid|Gid|Groups|Cap(Inh|Prm|Eff|Bnd|Amb)|NoNewPrivs|Seccomp):/p' "/proc/$process/status"
done
kill "$child_pid"
wait "$child_pid" || test "$?" -eq 143
```

**Expected and verify.** The child reports the shell as its parent and usually shares the user, group and supplementary credentials. Check the absence of an effective capability grant in an ordinary unprivileged shell. Compare the four numeric ID columns against [11.9](README.md#119-process-identity-and-credential-propagation). Use exercise 8 for a contrast across privileged and ordinary exec.

**Mechanism and security.** The child inherits credentials before running a new program image. Kernel access checks use the live credential snapshot at the operation. A PID can be recycled and procfs access can be limited. Capture time and process ancestry when using the values as evidence. **Cleanup.** The block terminates and reaps the child.

## 12. Run a restricted systemd service

**Objective and prerequisites.** Read R7 with the service's ACL and write a receipt to managed state. Verify that an otherwise writable directory becomes read-only in the service's mount namespace. Use systemd as PID 1 in the disposable VM, with mount namespaces supported, and the ACL grants left by exercise 6. Confirm `/etc/systemd/system/iam11-lab.service`, `/var/lib/iam11-lab` and the executable below are unused.

**Changes.**

```bash
sudo install -d -m 0750 -o iamlab_svc -g iamlab_svc /srv/iam11-lab/scratch
sudo runuser -u iamlab_svc -- touch /srv/iam11-lab/scratch/outside
sudo install -m 0755 -o root -g root /dev/null /srv/iam11-lab/worker
sudo tee /srv/iam11-lab/worker >/dev/null <<'SH'
#!/bin/sh
set -eu
/usr/bin/id
grep -E '^(CapEff|CapBnd|NoNewPrivs):' /proc/self/status
/usr/bin/cat /srv/iam11-lab/records/R7 > "$STATE_DIRECTORY/receipt"
if /usr/bin/touch /srv/iam11-lab/scratch/inside; then
    echo "unexpected write in read-only scratch" >&2
    exit 1
fi
SH
sudo tee /etc/systemd/system/iam11-lab.service >/dev/null <<'UNIT'
[Unit]
Description=IAM 11 records identity exercise

[Service]
Type=oneshot
User=iamlab_svc
Group=iamlab_svc
ExecStart=/srv/iam11-lab/worker
StateDirectory=iam11-lab
StateDirectoryMode=0750
UMask=0027
NoNewPrivileges=yes
CapabilityBoundingSet=
AmbientCapabilities=
ProtectSystem=strict
ProtectHome=yes
UNIT

sudo systemd-analyze verify /etc/systemd/system/iam11-lab.service
sudo systemctl daemon-reload
sudo systemctl start iam11-lab.service
sudo journalctl -u iam11-lab.service -b -n 25 --no-pager
sudo stat -c '%U:%G %a %n' /var/lib/iam11-lab/receipt
sudo cat /var/lib/iam11-lab/receipt
test ! -e /srv/iam11-lab/scratch/inside
```

**Expected and verify.** The journal identifies the non-root service, zero bounding and effective capability masks and `NoNewPrivs: 1`. The receipt contains R7 and is owned by the service. The failed write should report a read-only filesystem, while the same user successfully created `outside` before the unit started. A oneshot service normally becomes inactive on successful exit. Check the logged exit status and receipt. A policy or sandbox setup error needs diagnosis before interpreting the negative test.

**Mechanism and security.** Systemd configures identity, capabilities and a mount view before exec. The state directory is a managed writable exception. DAC and ACLs still govern read and write access. For a real worker, keep unit and script ownership with administrators and use an independently verified network credential if the workload calls another service. [systemd.exec](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html)

**Cleanup.**

```bash
sudo systemctl stop iam11-lab.service
sudo systemctl reset-failed iam11-lab.service 2>/dev/null || true
sudo rm /etc/systemd/system/iam11-lab.service
sudo systemctl daemon-reload
sudo rm -r /var/lib/iam11-lab /srv/iam11-lab/scratch
sudo rm /srv/iam11-lab/worker
```

## 13. Compare DAC and SELinux decisions

**Objective and prerequisites.** Compare two HTTP requests whose files have the same DAC permissions and different SELinux types. Use a separate disposable RHEL 9 VM with SELinux enforcing and the distribution's `httpd`, `policycoreutils`, `audit` and `curl` packages. Prepare the VM network with loopback-only access to the test server. Assume a fresh, package-default Apache service, an unused port 80 and running audit collection. Check `getenforce` and stop the exercise if it is not enforcing.

**Changes.**

```bash
good=/var/www/html/iam11-good.txt
bad=/var/www/html/iam11-bad.txt
test ! -e "$good" && test ! -e "$bad"
printf '%s\n' 'synthetic record' | sudo tee "$good" "$bad" >/dev/null
sudo chmod 0644 "$good" "$bad"
sudo restorecon -v "$good" "$bad"
sudo chcon -t user_home_t "$bad"
sudo systemctl start httpd
ls -lZ "$good" "$bad"
ps -eZ | awk '/httpd/'
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1/iam11-good.txt
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1/iam11-bad.txt
sudo ausearch -m AVC,USER_AVC -ts recent -c httpd -i
sudo restorecon -v "$bad"
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1/iam11-bad.txt
```

**Expected and verify.** On the reference RHEL policy, expect `200` for the correctly labeled file, `403` for the wrong type and `200` after restoring the default. Confirm the worker runs in its intended domain and compare labels and AVC target details. If both requests fail, inspect Apache configuration and path permissions. If both succeed, inspect the actual domain, labels and SELinux booleans before interpreting the result.

**Mechanism and security.** The LSM evaluates the process domain and file type independently of the mode. Use `restorecon` to recover the documented path label, preserving enforcement. [RHEL 9 SELinux troubleshooting](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/using_selinux/troubleshooting-problems-related-to-selinux_using-selinux)

**Cleanup.** Stop the test server with `sudo systemctl stop httpd`, remove the two fixture files using `sudo rm -- "$good" "$bad"`, and restore or discard this dedicated VM.

**AppArmor observation option.** On an Ubuntu VM with AppArmor and a running profiled service, use `sudo aa-status`, `sudo cat /proc/PID/attr/current` with the actual PID. Filter kernel logs with `sudo journalctl -k -b --no-pager | grep -F 'apparmor="DENIED"'`. Confirm the process label matches the expected loaded profile. Look for profile, path, operation and requested mask in existing test events. A lack of matching records can mean no denied events or a different log destination. This option leaves configuration in place. [Ubuntu AppArmor guide](https://ubuntu.com/server/docs/how-to/security/apparmor/)

## 14. Inspect a user namespace and container mapping

**Objective and prerequisites.** Compare the same user inside and outside a user namespace. Use a regular account on a disposable VM that permits unprivileged user namespaces, `unshare` from util-linux and procfs. This starts a temporary namespace and leaves host policy in place.

```bash
id
cat /proc/self/uid_map /proc/self/gid_map
unshare --user --map-root-user sh -c '
  id
  cat /proc/self/uid_map /proc/self/gid_map
  cat /proc/self/setgroups
'
```

**Expected and verify.** From the initial namespace, the inner display is UID/GID 0, with one-ID mappings to the outer user's UID and primary GID. `setgroups` normally shows `deny` for this unprivileged mapping. If `unshare` returns `EPERM`, use a test VM with user namespace support or observe an existing authorized rootless runtime.

For a container variation, use an approved minimal image already loaded in an existing **rootless Docker context**. Substitute its local tag or digest below. A container is created temporarily, with no network and all runtime capabilities dropped.

```bash
docker info --format '{{json .SecurityOptions}}'
# Continue only if this context is rootless.
docker run --pull=never --rm --network none --cap-drop ALL --user 0:0 \
  --security-opt no-new-privileges --entrypoint /bin/sh APPROVED_LOCAL_IMAGE \
  -c 'id; cat /proc/self/uid_map /proc/self/gid_map'
```

**Expected and verify.** Compare mapped outer IDs with the regular user's IDs. Extra rows can correspond to subordinate ranges. On a host with a single-level rootless context, confirm the resulting outer range by inspecting the live host PID's map for a running lab workload. Parent-side and namespace-side readings can differ with nesting. `/etc/subuid` and `/etc/subgid` list authorizations for mappings, while the procfs entries show the mapping actually in use.

**Mechanism and security.** UID zero in the test namespace has authority within that namespace and over certain resources it owns. Its numeric mapping determines identity for host resources. `--cap-drop ALL` further reduces runtime privilege. **Cleanup.** The shell exits and Docker `--rm` removes the container when it exits. [user_namespaces(7)](https://man7.org/linux/man-pages/man7/user_namespaces.7.html), [Docker rootless mode](https://docs.docker.com/engine/security/rootless/)

## 15. Audit authentication and file access

**Objective and prerequisites.** Correlate an authentication or sudo attempt with a separate resource operation. Use the main disposable VM, exercises 4–7 and 9 if available, and an active Audit daemon. The temporary syscall rule below assumes x86-64 with native 64-bit `cat` and a mutable audit rule set. Check `sudo auditctl -s` and existing rules first. If policy locks audit configuration, use existing records and keep the policy in place.

```bash
sudo journalctl -t sudo -b -n 30 --no-pager
sudo journalctl -u sshd.service -u ssh.service -b -n 30 --no-pager
getent passwd 0
awk -F: '$3 == 0 {print $1 ":" $3}' /etc/passwd
sudo auditctl -s
sudo auditctl -l
```

**Changes.** Add a temporary rule scoped to the fixture. Use the unique key only if it is unused.

```bash
audit_target=/srv/iam11-lab/records/R7
sudo auditctl -a always,exit -F arch=b64 -F path="$audit_target" -F perm=r -k iam11_r7
sudo runuser -u iamlab_ada -- cat "$audit_target"
sudo ausearch -k iam11_r7 -ts recent
sudo ausearch -k iam11_r7 -ts recent -i
sudo auditctl -s
```

**Expected and verify.** Ada's read succeeds through group access. An event selected by the rule should include the executable and `success=yes`, with path and syscall records grouped under a shared event serial. Journal entries for the sudo exercise, when retained and routed there, should show the caller, target and attempted command. For a denial variation, use the existing protected fixture and temporarily remove the read bit from the ACL mask with `sudo setfacl -m m::--- "$audit_target"`. Repeat Ada's read, expect permission denied, then restore with `sudo setfacl -m m::r-- "$audit_target"`. Look for a failed audit event. An earlier path denial, a suppressing audit rule, ABI mismatch or collector loss can affect coverage. Check status and rule ordering and keep raw numeric records for attribution.

**Mechanism and security.** The journal gives service-level authentication and policy context. The kernel audit record can show an attempted effect and actor credentials, including audit login UID when initialized. `runuser` in this exercise may retain the administrator's audit login UID. `getent passwd 0` shows the entry selected by lookup. The local file scan can discover additional local UID 0 records. Inventory any central source separately. [auditctl(8)](https://man7.org/linux/man-pages/man8/auditctl.8.html), [ausearch(8)](https://man7.org/linux/man-pages/man8/ausearch.8.html)

**Cleanup.**

```bash
sudo auditctl -d always,exit -F arch=b64 -F path="$audit_target" -F perm=r -k iam11_r7
sudo auditctl -l
```

## Final cleanup

Remove the exact lab rules before deleting the objects they target. Exit any remaining lab shells and stop the service. Inspect `ps -U iamlab_ada,iamlab_svc -o pid,ppid,args` and resolve any remaining lab tasks. After running the per-exercise cleanup steps, remove the fixture and its accounts on this disposable VM.

```bash
sudo rm -f /etc/sudoers.d/iam11-lab /etc/pam.d/iam11-lab
sudo visudo -c
sudo rm -r /srv/iam11-lab
sudo userdel -r iamlab_ada
sudo userdel iamlab_svc
if getent group iamlab_svc >/dev/null; then
  sudo groupdel iamlab_svc
fi
sudo groupdel iamlab_readers
getent passwd iamlab_ada iamlab_svc
getent group iamlab_ada iamlab_svc iamlab_readers
```

Some shadow configurations leave the private Ada group after user deletion. If you verified it was created by exercise 2 and it is still present, remove it with `sudo groupdel iamlab_ada`. Verify that the names and fixture are gone and discard or revert the VM snapshot. Preserve only authorized exercise evidence.

### Enterprise acceptance variation

On a separate joined lab fleet, provision a synthetic employee, use a short-lived SSH certificate, and observe login, group-mediated read and permitted sudo separately. Hold a live SSH session and an open file across directory deactivation. Probe again from a fresh connection, through the existing session and on a deliberately disconnected VM. After supported cache refresh and session termination, record each last successful operation, which authority stopped it and which logs corroborate that result. Restore connectivity and check that stale assignments do not return. Use the [enterprise sequence](README.md#1112-enterprise-linux-iam) and [eight decision traces](README.md#1114-integrated-access-decision-walkthroughs) to interpret the observed results.
