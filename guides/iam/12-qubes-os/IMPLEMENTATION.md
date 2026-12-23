---
title: "Qubes OS architecture and verification exercises"
asd_ste_reference: "Issue 9 (January 2025), inherited from the IAM guide for plain-language guidance"
---

# Qubes OS architecture and verification exercises

[Module 12](README.md) · [Evidence](RESEARCH.md) · [Master index](../README.md)

Use a dedicated, updated Qubes OS 4.3 laboratory installation with supported hardware and synthetic data. Verify the release and hardware against [Qubes requirements](https://doc.qubes-os.org/en/r4.3/user/hardware/system-requirements.html), [the installer guide](https://doc.qubes-os.org/en/r4.3/user/downloading-installing-upgrading/installation-guide.html) and [signature verification](https://doc.qubes-os.org/en/r4.3/project-security/verifying-signatures.html). Do firmware or disk installation work only under that machine's authorized installation procedure. A nested Qubes guest can help with some management exercises when explicitly supported by your test environment. It cannot establish physical controller isolation or represent the real hardware trust boundary. A conventional Linux shell cannot run these Qubes exercises. See the [execution record](RESEARCH.md#execution-evidence).

**Observe** reads state. **Changes** modifies a qube or policy. **Destructive** removes lab data permanently from the qube interface. Run commands in the named domain. Do not copy untrusted payloads into Dom0, enable Dom0 networking or alter isolation settings to run the exercises. Use only newly created `iam12-*` qubes, keep existing qubes and defaults in place, and stop when a command or expected check fails. Name and release differences matter. Confirm each command against local help when the interface differs. Qubes administrative access is required for Dom0 actions.

## 1. Explore the running architecture

**Objective and prerequisites.** Identify the management domain, hypervisor and one network path. Use the clean lab installation and a Dom0 terminal.

**Observe in Dom0.**

```bash
cat /etc/qubes-release
sudo xl info | grep -E '^(xen_major|xen_minor|xen_extra|virt_caps)'
sudo xl list
qvm-ls
qubes-prefs default_netvm
qubes-prefs updatevm
```

**Expected and verification.** Compare Xen's running domains with the broader `qvm-ls` inventory. Halted qubes can exist in Qubes configuration without a running Xen domain. Record the hypervisor version, the designated network and update providers, and their status. In a running Linux app qube, use `id` and `ip route` to compare the guest view. Keep raw host inventory private.

**Mechanism and security.** Xen reports domain execution state, while Qubes management preserves names, relationships and lifecycle state. The update path is a managed service distinct from ordinary Dom0 network browsing. **Cleanup.** None.

## 2. Inspect qubes and their ancestry

**Objective and prerequisites.** Trace a real AppVM's TemplateVM, upstream NetVM, private volume and disposable template. Use a preexisting lab AppVM. Replace the fixture string below with its name after verifying its class in `qvm-ls`.

**Observe in Dom0.**

```bash
qube=REPLACE_WITH_EXISTING_LAB_APPVM
qvm-ls --fields NAME,CLASS,STATE,TEMPLATE,NETVM,LABEL
qvm-prefs "$qube" template
qvm-prefs "$qube" netvm
qvm-prefs "$qube" default_dispvm
qvm-volume list "$qube"
```

**Expected and verification.** Identify which template supplies system files and which storage belongs to the AppVM. Follow subsequent `netvm` properties upstream until a physical driver domain or the end of the chain. A color or name alone cannot identify either route or trust.

**Mechanism and security.** The management metadata controls startup dependencies and links. Similar-looking qubes can have different policy and devices. **Cleanup.** None.

## 3. Create two offline app qubes

**Objective and prerequisites.** Demonstrate separate private homes using the same installed, supported Linux template. Use a fresh pair of names in Dom0 and a template with a working terminal. Confirm via `qvm-ls` that `iam12-intake` and `iam12-records` are unused.

**Changes in Dom0.** Set `template` to your verified template name. Do not start either qube until both have the intended offline setting.

```bash
template=REPLACE_WITH_INSTALLED_TEMPLATE
qvm-create --class AppVM --template "$template" --label red iam12-intake
qvm-create --class AppVM --template "$template" --label green iam12-records
qvm-prefs iam12-intake netvm ''
qvm-prefs iam12-records netvm ''
qvm-prefs iam12-intake netvm
qvm-prefs iam12-records netvm
```

Open each terminal from the Qubes application menu. In `iam12-intake` create a marker and in `iam12-records` run the negative check.

```bash
# In iam12-intake.
printf '%s\n' 'synthetic record R7' > "$HOME/iam12-r7.txt"
```

```bash
# In iam12-records.
test ! -e "$HOME/iam12-r7.txt"
```

**Expected and verification.** The same guest username may appear in both. The independently created second home lacks the marker. Restart `iam12-intake` via Qube Manager and confirm its home marker remains. Verify the offline properties and the lack of an upstream virtual route.

**Mechanism and security.** The root volume source is shared through the template design. Private state belongs to each AppVM. Disabling a NetVM leaves inter-qube services to their own policies. **Cleanup.** Retain these two qubes until the final cleanup.

## 4. Clone and manage a TemplateVM

**Objective and prerequisites.** Check how a template change becomes visible to a dependent AppVM without changing system-wide defaults. Use the supported template selected in exercise 3 and verify that `iam12-template` and `iam12-child` are unused.

**Changes in Dom0.** Keep the source template shut down for the clone and retain its existing role. Inspect it for devices or settings that should not be inherited. Use a clean vendor template without assigned devices for this exercise.

```bash
qvm-template list --installed
qvm-template list --available
qvm-clone "$template" iam12-template
qvm-prefs iam12-template netvm ''
qvm-create --class AppVM --template iam12-template --label yellow iam12-child
qvm-prefs iam12-child netvm ''
qvm-prefs iam12-child template
```

Open the template terminal via the Qubes menu. In `iam12-template`, create a marker in the root filesystem, then shut down the template through Qube Manager and wait. Launch the child and check the marker.

```bash
# In iam12-template.
printf '%s\n' 'managed template marker' | sudo tee /etc/iam12-marker >/dev/null
```

```bash
# In iam12-child after the template has stopped.
cat /etc/iam12-marker
printf '%s\n' 'child private marker' > "$HOME/iam12-child.txt"
sudo rm /etc/iam12-marker
```

**Expected and verification.** Before restart the marker is absent in the child. After rebooting the child through Qube Manager, the root marker returns and the home marker persists. Use the Qubes Update tool to update the clone if updates are offered, shut it down and check descendants after restart. Select only supported and trusted template repositories when installing a fresh template, using the Qubes Template Manager or the documented `qvm-template install NAME` command. [Qubes templates](https://doc.qubes-os.org/en/r4.3/user/templates/templates.html), [Update procedure](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-update.html)

**Mechanism and security.** Template and private volume lifetimes differ. The root marker models a change all descendants can inherit. Template package installation and source selection are wide-scope changes. **Cleanup.** Shut down the child and template. Keep the template for the recovery fixture if continuing. Remove the child before removing the clone in final cleanup.

## 5. Run an offline disposable and verify reset

**Objective and prerequisites.** Demonstrate instance reset without sending data to an external service. Use the approved template from exercise 3, verify that `iam12-dvm` is unused and find the desktop launcher identifier for an installed browser. For a template with Firefox registered as `firefox`, use the exact example. Otherwise select the actual eligible browser through the Qubes menu after enabling disposable application menus per the official customization guide.

**Changes in Dom0.**

```bash
qvm-create --class AppVM --template "$template" --label red iam12-dvm
qvm-prefs iam12-dvm netvm ''
qvm-prefs iam12-dvm template_for_dispvms True
qvm-run --dispvm=iam12-dvm --service -- qubes.StartApp+firefox
```

In the anonymous browser disposable, visit `about:blank`. Save a bookmark for that page under a unique fixture name. Use Qube Manager to record the running `disp*` instance and confirm the offline NetVM setting. Close the browser. If the instance remains active, shut down the exact disposable in Qube Manager. Relaunch with the same command.

**Expected and verification.** The next anonymous instance has the configured base profile and no bookmark created in the terminated instance. The new instance's label should correspond to the disposable environment. Confirm the old instance is absent from the active inventory.

**Mechanism and security.** A disposable inherits initial qube state. Subsequent instance changes normally disappear at shutdown. Any data returned to the source, transferred to another qube or sent through an authorized channel has its own lifetime. **Cleanup.** Close both disposable instances and keep the base until final cleanup. [Qubes disposable guide](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-use-disposables.html), [Disposable customization](https://doc.qubes-os.org/en/r4.3/user/advanced-topics/disposable-customization.html)

## 6. Assign and withdraw an upstream network provider

**Objective and prerequisites.** Change an AppVM's route without changing its Unix login identity. Use the lab's approved upstream firewall qube and `iam12-intake`. Keep `iam12-records` offline. Run route inspection without generating external traffic.

**Changes in Dom0.** Replace the placeholder with the firewall provider confirmed in exercises 1 and 2. Shut down the intake qube first.

```bash
lab_netvm=REPLACE_WITH_LAB_FIREWALL_PROVIDER
qvm-prefs iam12-intake netvm "$lab_netvm"
qvm-prefs iam12-intake netvm
qvm-prefs "$lab_netvm" provides_network
```

Start the qube from the app menu. Inspect in `iam12-intake`.

```bash
id
ip -br addr
ip route show default
ip -6 route show default
```

Shut it down through Qube Manager and run in **Dom0**:

```bash
qvm-prefs iam12-intake netvm ''
qvm-prefs iam12-intake netvm
```

**Expected and verification.** With an upstream provider configured and working, the guest has its assigned virtual interface and an IPv4 route. IPv6 depends on deployment. After restart with no NetVM, confirm there is no default route over the Qubes link. The guest UID remains the same.

**Mechanism and security.** Qubes assigns a virtual networking path independently of the process identity. AppVM traffic then depends on the provider and its rules. **Cleanup.** Leave intake offline. [Qubes networking](https://doc.qubes-os.org/en/r4.3/developer/system/networking.html)

## 7. Verify outbound firewall enforcement

**Objective and prerequisites.** Prove a managed provider distinguishes an allowed HTTPS port from a denied nearby port. Use the isolated lab network with an IPv4 HTTPS server you control, a certificate trusted by the guest, and listeners on both 443 and 8443. Use an upstream firewall qube distinct from the endpoint. Resolve the intended lab hostname and choose its fixed test IPv4 address. If no such server is available, run only the rule observation and note that enforcement was untested. Confirm `iam12-nettest` is unused.

**Changes in Dom0.** Replace the placeholder IP. Use the template and provider chosen earlier. The initial `action=accept` rule should be the only rule on the freshly created fixture before proceeding. Use the documented CLI rule syntax. [qvm-firewall manual](https://doc.qubes-os.org/projects/core-admin-client/en/stable/manpages/qvm-firewall.html)

```bash
lab_ip=REPLACE_WITH_CONTROLLED_IPV4
qvm-create --class AppVM --template "$template" --label orange iam12-nettest
qvm-prefs iam12-nettest netvm "$lab_netvm"
qvm-firewall iam12-nettest list
qvm-firewall iam12-nettest add --before=0 action=accept dsthost="$lab_ip/32" proto=tcp dstports=443
qvm-firewall iam12-nettest add --before=1 action=drop
qvm-firewall iam12-nettest list
```

Start `iam12-nettest`. In that qube set the same IP and the certificate's hostname, then run the two checks using fresh connections. Use the lab's verified trust store.

```bash
lab_ip=REPLACE_WITH_CONTROLLED_IPV4
lab_host=REPLACE_WITH_CONTROLLED_HTTPS_NAME
curl --fail --connect-timeout 5 --max-time 10 \
  --resolve "$lab_host:443:$lab_ip" "https://$lab_host/"
curl --fail --connect-timeout 5 --max-time 10 \
  --resolve "$lab_host:8443:$lab_ip" "https://$lab_host:8443/"
```

**Expected and verification.** The first succeeds and the second fails at the connection under the expected rules. From a separately authorized test client, verify both endpoints respond before attributing failure to the firewall. Inspect rule order and server logs. If the first fails, check assignment, endpoint trust and routing. If the second succeeds, stop the test qube and investigate the active provider and rule deployment.

**Mechanism and security.** The upstream provider filters forwarded traffic for the workload. A fixed address removes DNS changes from this specific test. This does not verify a VPN, Tor, update proxy policy or every protocol. **Cleanup.** Shut down `iam12-nettest` and remove it at final cleanup. Retain the rule until removal or keep the fixture offline. [Qubes firewall](https://doc.qubes-os.org/en/r4.3/user/security-in-qubes/firewall.html)

## 8. Copy a file through an explicit policy

**Objective and prerequisites.** Test authorized transport between synthetic offline qubes, refusal at confirmation and denial to an unintended target. Use `iam12-intake`, `iam12-records` and `iam12-child`, all with no NetVM. Review policy order first. Use a unique `10-iam12-lab.policy` under `/etc/qubes/policy.d/`. If an existing earlier applicable rule or an include would shadow the fixture, resolve it within your dedicated lab's approved change procedure before testing. Do not overwrite a preexisting drop-in.

**Changes in Dom0.** Install using the trusted Dom0 terminal. The check and creation below avoid overwriting an existing rule. The ask action pins the eligible destination.

```bash
sudo sh -c '
  set -C
  umask 022
  cat > /etc/qubes/policy.d/10-iam12-lab.policy
' <<'POLICY'
qubes.Filecopy + iam12-intake @default ask target=iam12-records default_target=iam12-records
qubes.Filecopy + iam12-intake iam12-records ask target=iam12-records default_target=iam12-records
qubes.Filecopy * iam12-intake @anyvm deny
qubes.Filecopy * @anyvm iam12-records deny
qubes.Filecopy * iam12-records @anyvm deny
POLICY
```

From **`iam12-intake`**, attempt the denied target first using the explicit-target compatibility command if your guest provides it. The supported interactive command `qvm-copy` requests the default target selector, and the first rule pins the choice to `iam12-records`. Refuse the first confirmation. Confirm that **`iam12-records`** has no copy, then repeat and accept when the displayed source, service and target match the plan.

```bash
if command -v qvm-copy-to-vm >/dev/null; then
  qvm-copy-to-vm iam12-child "$HOME/iam12-r7.txt"
fi
qvm-copy "$HOME/iam12-r7.txt"
```

In **`iam12-records`**, after acceptance inspect the content with a text utility and verify the fixture. In a real workflow keep transferred data untrusted and open active formats only through the approved inspection path.

```bash
received="$HOME/QubesIncoming/iam12-intake/iam12-r7.txt"
test -f "$received"
grep -Fx 'synthetic record R7' "$received"
```

**Expected and verification.** The compatibility command, when available, is denied for the unintended target. The interactive selector offers only records, refusal creates no file, and an approved request creates the expected incoming artifact. Check that the wrong target really lacks the file and that a return copy from records is denied for this service. If no prompt appears when required, investigate earlier rules before proceeding.

**Mechanism and security.** The source domain and named service control the policy match. A receiver gets untrusted input even after the prompt. These rules are for `qubes.Filecopy` only. Clipboard, open services, network and administrative paths have separate controls. **Cleanup.** Remove only the synthetic received file and the lab policy before deleting the qubes. Remove the Dom0 drop-in with `sudo rm -- /etc/qubes/policy.d/10-iam12-lab.policy` after exercise 9. Its removal returns this service to the remainder of the host's policy. [Qubes qrexec](https://doc.qubes-os.org/en/r4.3/developer/services/qrexec.html), [File copy guide](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-copy-and-move-files.html)

## 9. Read qrexec policy order and correlate a decision

**Objective and prerequisites.** Distinguish a policy decision from successful service handling. Use the active rule from exercise 8, an administrator terminal, and a narrow test time window. Expect local package and logging differences.

**Observe in Dom0.**

```bash
sudo grep -nE 'qubes\.Filecopy|^[[:space:]]*!include|^[[:space:]]*\*' \
  /etc/qubes/policy.d/*.policy
sudo journalctl -b -u qubes-qrexec-policy-daemon.service --since '10 minutes ago' --no-pager
```

Inspect any referenced include and active runtime rules in `/run/qubes/policy.d/` when present. The grep is a reading aid. It has no policy evaluation semantics. Record expected and observed outcomes before comparing time, source, service, requested target and result with available events. Check destination presence independently.

**Expected and verification.** The first applicable file-copy rule chooses the exact ask case or a deny. The log command can return no record with different routing or instrumentation. Use the installed policy daemon's service naming and authorized logs if needed. Distinguish rejection by policy, operator refusal and accepted transport followed by handler failure.

**Mechanism and security.** Policy is centralized for the decision, while service data processing happens in the receiving domain. The logs reflect available instrumentation and do not prove the bytes arrived intact. **Cleanup.** Remove the exercise 8 drop-in and incoming fixture as described. [Qubes qrexec policy manual](https://doc.qubes-os.org/projects/core-qrexec/en/stable/qrexec-policy.html)

## 10. Observe and attach a single USB device

**Objective and prerequisites.** Verify a physical controller belongs to the USB qube and then forward only one lab device. Use physical Qubes hardware, an existing working USB qube, a verified port on its controller, a separate trusted keyboard and pointing path, and a known spare USB device with no sensitive data. The USB provider and receiver need templates with the supported `qubes-usb-proxy` package. Use `iam12-intake` or a separate offline device test qube. Skip attachment if the controller or trusted input path is uncertain.

**Observe in Dom0.**

```bash
qvm-pci list
qvm-usb list
qvm-prefs sys-usb netvm
```

If your USB qube has another name, use the verified name. Connect the test device to the verified isolated port and identify its backend-qualified ID in the Devices widget or `qvm-usb list`.

**Changes in Dom0.** Replace the placeholder with the observed ID, such as `sys-usb:2-1`, and use only the offline test destination.

```bash
usb_id=REPLACE_WITH_BACKEND_QUALIFIED_ID
qvm-usb attach iam12-intake "$usb_id"
qvm-usb list
qvm-usb detach iam12-intake "$usb_id"
qvm-usb list
```

**Expected and verification.** The USB device appears as attached to the test destination, then detached. If available, use `lsusb` in the receiving guest while attached and compare after detach. Avoid opening or mounting device contents for this test. Check that only the intended device was forwarded and the PCI controller stays in its service qube.

**Mechanism and security.** The service qube owns the physical controller. Forwarding one USB device carries its protocol into the destination. No assignment of an entire controller or persistent attachment is needed. **Cleanup.** Detach before unplugging and verify the recipient no longer sees the device. [Qubes USB qubes](https://www.qubes-os.org/doc/USBVM/), [Qubes USB device guide](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-use-usb-devices.html), [Qubes device CLI](https://doc.qubes-os.org/projects/core-admin-client/en/stable/manpages/qvm-device.html)

## 11. Verify and restore a scoped backup

**Objective and prerequisites.** Back up synthetic data and prove restoration into an isolated target. Use exercise 3's intake qube, a dedicated backup destination qube or approved removable storage held by a storage qube, sufficient space and a unique lab passphrase. A second Qubes lab installation with the corresponding template makes the restoration step conflict-free.

**Changes via Qubes backup and restore tools.**

1. Confirm the source file content and record its hash in the source qube using `sha256sum "$HOME/iam12-r7.txt"`. Shut it down through Qube Manager for the test.
2. Start **Backup Qubes** or the backup flow from Qube Manager. Select only `iam12-intake`. Choose the approved destination qube and a lab backup directory with available space. Use the test passphrase and note the exact backup filename. Preserve the original qube and its dependency record.
3. Open **Restore Qubes** on the isolated restore installation. Point to the backup in the owning qube and choose the integrity-verification option before restoring. Check the displayed inventory. If the template or destination name conflicts, use an isolated test target that resolves the conflict deliberately. Do not choose broad options that silently substitute current default network or template settings.
4. Restore the lab qube. Inspect its template, devices and network association in Qube Manager before startup. Set `netvm` to none on the restored fixture if necessary. Start it offline, inspect the synthetic file and compare the hash. If no second installation is available, report the integrity result and leave startup verification pending.

**Expected and verification.** Incorrect or damaged backups cannot pass integrity verification under the documented checks. The known-good restore contains the intended file and no unexpected network or device dependencies. A hash checks equality against an independently recorded value. It does not establish trust in the original source.

**Mechanism and security.** The supported tools export and restore selected qube data with protected backup formatting. A backup can carry a compromise from its source and can omit policy kept outside selected qubes. **Cleanup.** Shut down and delete only the restored test qube on the restore installation after recording results. Remove the lab backup and archive only authorized verification records. [Backup guide](https://doc.qubes-os.org/en/r4.3/user/how-to-guides/how-to-back-up-restore-and-migrate.html), [Restore manual](https://doc.qubes-os.org/projects/core-admin-client/en/stable/manpages/qvm-backup-restore.html)

## 12. Rehearse replacing a compromised app qube

**Objective and prerequisites.** Rebuild instead of trusting the old private volume. Use `iam12-intake` as the simulated incident qube. Use only benign state to model persistence. Have an approved independent template and a clean name `iam12-recovered`.

1. In the intake guest, create a harmless exercise marker `printf '%s\n' incident-drill > "$HOME/iam12-incident.txt"`. Record which other fixtures received data or credentials. Check relevant Dom0 and guest records while preserving only authorized evidence.
2. Shut down `iam12-intake` when permitted by the incident plan. Confirm it is offline and detach any assigned lab peripheral. Verify the policy drop-in from exercise 8 has been cleaned up. During a real incident, freeze or deny applicable transfer routes, coordinate preservation before shutdown and revoke remote credentials from a trusted environment.
3. In **Dom0**, create a new AppVM from the independently trusted template. Do not use the simulated incident qube as a clone source.

```bash
recovery_template=REPLACE_WITH_VERIFIED_TEMPLATE
qvm-create --class AppVM --template "$recovery_template" --label yellow iam12-recovered
qvm-prefs iam12-recovered netvm ''
qvm-prefs iam12-recovered template
qvm-prefs iam12-recovered netvm
```

4. Open the recovered qube offline. Verify `test ! -e "$HOME/iam12-incident.txt"`. Recreate the known synthetic R7 artifact from the recorded expected text or restore a separately verified version through a reviewed transfer. Compare its content and verify no unnecessary network, device or transfer permissions were added.

**Expected and verification.** The new qube inherits trusted root state and has no incident marker. The old private volume remains preserved until the disposition decision. Record the state of the old qube, each exposed transfer and any separately revoked credential.

**Mechanism and security.** A new qube, trusted template and clean private volume are separate prerequisites for this recovery. A marker test illustrates state separation. It cannot attest an actual incident is contained. **Cleanup.** Shut down the recovered qube and include it in final cleanup. Retain the simulated incident qube only for the scheduled drill, then remove it under lab authorization. [Threat model and limits](README.md#1211-threat-model-and-security-limits)

## 13. Inspect security-related configuration

**Objective and prerequisites.** Produce a local acceptance record of the workstation's real trust graph. Use Dom0 observation with administrator access. Keep topology, policy and hardware details local unless needed for authorized review.

```bash
qvm-ls --fields NAME,CLASS,STATE,TEMPLATE,NETVM,LABEL
qvm-prefs iam12-records netvm
qvm-prefs iam12-records default_dispvm
qvm-template list --installed
qvm-pci list
qvm-usb list
sudo xl dmesg | grep -iE 'iommu|remapp|vtd|amd-vi'
```

Inspect loaded Qubes and Xen versions, storage pool settings, selected template versions and Qubes update status. Compare actual paths with the diagram in [12.2](README.md#122-qubes-os-architecture). Check whether policy additions affect multiple qubes and whether Dom0 has unexpected devices or network configuration. Record how each finding was checked and who can change it.

**Expected and verification.** The records fixture has no NetVM or forwarded device. The list shows the intended template and device assignments. Boot messages provide clues about IOMMU configuration where supported. Missing or ambiguous output requires checking the platform and relevant Qubes documentation. Confirm functionality with the appropriate known-device test.

**Mechanism and security.** Program output is a snapshot of the running configuration. Hardware isolation and secure administration depend on actual topology and firmware, not a passing grep. **Cleanup.** None for the observation. Retain the sanitized acceptance record under lab policy. [Qubes hardware requirements](https://doc.qubes-os.org/en/r4.3/user/hardware/system-requirements.html)

## Final cleanup

Detach test devices and remove `10-iam12-lab.policy` if still present. Shut down anonymous disposables, the created AppVMs and the cloned template. Check the list and remove only objects you created with Qube Manager. Remove `iam12-child` before `iam12-template`, and any remaining disposable instance before `iam12-dvm`. The other lab qubes are `iam12-intake`, `iam12-records`, `iam12-nettest` and `iam12-recovered`. Stop on dependency warnings. **Destructive:** removing a qube deletes its private lab data and can affect dependents. Verify `qvm-ls` and the policy directory afterward, and remove temporary lab backup data from its approved destination after the verification record is complete.

[Chapter](README.md) · [Evidence and review notes](RESEARCH.md)
