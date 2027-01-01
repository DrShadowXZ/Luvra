# Luvra user guide

[Back to Luvra](../README.md)

## Start

Run as your desktop user on Linux with Bash, standard GNU utilities, working graphics drivers, fonts and executable temporary storage. Allow space for extraction and a user runtime. Hardware access depends on drivers and permissions.

```sh
chmod +x Luvra-*-x86_64.AppImage
./Luvra-*-x86_64.AppImage
```

The launcher uses unsquashfs on every run. The first launch installs a private copy under ~/.local/share/luma and user services under ~/.config/systemd/user. Settings stay under ~/.config/luma. Back them up before upgrades. A VERSION change refreshes the runtime. Desktop autostart handles login. Use systemd user services and logind for background effects, mapped cooling and sleep handling.

## Scenes

Luvra comes with six scenes: Rig, Console, Halo, Room, Swarm and Singularity. Each one is a complete 3D interface with its own controls. Press **Scenes** in the corner of the window to see all six and click one to switch. Your lights, fans and profiles stay as they are. Nine color themes, dark and light, are a separate setting under Themes.

Every scene draws only the lighting devices that are connected and ready. Devices that are connected but cannot be controlled yet are listed under This computer with the reason. The 3D computer shows an air cooler unless a water cooler is detected. Change it under This computer → Cooler. Fans in the scene turn at the measured speed. When the computer reports no fan speed, for example a laptop without fan sensors, they follow the CPU temperature instead.

In the 3D view, drag to look around, scroll to move closer and click a part to select it. The scenes need a graphics driver with WebGL 2. Without it Luvra shows the same controls without the 3D view.

## Lighting changes

Switching devices recalls saved controls for each controller and zone. Devices in a group can keep different settings. Apply commits the selected target and clears temporary drafts. Older profiles may lack the original unscaled color or slider position. Luvra reads the profile and does not track changes made by other programs.

On supported memory with Direct mode the background service refreshes nonblack steady light data every two seconds. It also renders supported animations, including Sequential and Rain, as temporary Direct frames. Timing may differ from firmware effects. Off stays off. Automatic refresh requires a running user service and access to the devices.

Ocean, Sunset, Twinkle, Comet and the shared Random effect animate in a background process. Preview live temporarily takes over. Apply saves, Undo cancels. Software effects share Direct mode on the whole controller. Other zones can run separate software effects or still Direct colors. Applying a native animation to that controller ends its software animations. Close Lighting studio and restore the saved profile to resume. The mouse needs only one Direct LED for Aurora, Candle, Heartbeat and Color Shift. Multi-LED fan headers also offer Rain, Marquee, Visor, Sequential, Color Wave and Rainbow Wave.

On a supported motherboard, apply the same base color to both fan headers or select a single Direct motherboard color and use This computer → Save fan color for startup for a one-time static save. Verify by cold boot. Sleep blanking targets supported RAM and motherboard Direct LEDs. Firmware may override these during power transitions. Software effects resume after login or wake. During physical testing the USB controller reset on deep resume and briefly showed rainbow before the saved color returned. A one-time s2idle test avoided the flash. Luvra leaves system sleep policy unchanged. Login restore retries missing motherboard and memory devices. Apply updates the login profile. Only the explicit startup save writes the shared motherboard base color to flash.

## Set up

1. Close other RGB managers including tray processes. Luvra scans for controllers on a fresh setup. After connecting a device, choose Scan for devices under This computer. For missing devices, check [OpenRGB hardware support](https://openrgb.org/devices.html) and [Linux permissions](https://openrgb.org/udev). Install appropriate rules through your distro. No automatic kernel patching or elevated access.
2. If a header reports zero LEDs, use This computer → Lighting studio to set the actual connected addressable LED count from the hardware manual. Exit the studio and scan again. Splitters may mirror one signal across several fans.
3. Select a zone under Light. Choose Color order → Find the color order, test red, green and blue and enter the colors you see. Leave RGB unchanged if the colors already match. Test All lights with Preview live before Apply. Avoid fast animated effects if sensitive to flashing.
4. The shared preview clock drives compatible Direct LEDs. Device-specific mode controls depend on the controller. Saved native animations may drift because devices have separate clocks. Onboard modes may use a different channel order. Luvra avoids automatically previewing effects that write persistent device memory.
5. Apply updates the desktop login profile. Use Profiles for named snapshots. Confirm removal to move a snapshot to ~/.config/luma/trash. The login copy is separate.
6. This computer → When the computer starts shows reported storage support. Open the saved setup in Lighting studio, select a supported hardware mode such as Static and use Save to Device where available. Some modes save automatically. Verify after a cold start. A passive hub follows the upstream header. Software previews and login profiles cannot run before Linux starts.
7. Cooling displays available Linux sensors. On a new machine identify each fan and its sensor with the board manual and [Linux hwmon documentation](https://docs.kernel.org/hwmon/sysfs-interface.html). Use [Fan Control](https://github.com/wiiznokes/fan-control) through Cooling studio. Keep firmware control until you verify mappings, RPM, temperatures and fallback behavior. Enable login control only after testing. Avoid running multiple fan managers. All builds offer Default, Quiet, Balanced, Gaming, Max and Custom. Applying them through the headless worker requires the verified hardware mapping and preset files. Preset changes are acknowledged after PWM readback. Default releases owned channels to firmware. A failed switch requests Default instead of restarting Max. For power-on fan curves use BIOS/UEFI.

## Help with missing RAM or incorrect colors

Use This computer → Copy the report and review the text before sharing. Include which devices are missing, the expected and observed primary colors, and the exact error. A useful request for an assistant is below.

> Diagnose this Luvra setup using the attached report. Check controller support, motherboard header type, LED count, splitter topology and channel order. For missing RAM check kernel I2C adapters, i2c-dev, chipset driver, device permissions and firmware resource conflicts. Start with read-only checks. Explain each change and rollback. Avoid raw bus writes, bus probing, blanket permissions and firmware protection overrides. Give a separate verification test for each DIMM and fan group.

## Build and test

See [release review and build instructions](../REVIEW.md) for the offline build, source archives and library replacement. packaging/build-setup.sh creates a small setup build that downloads the bundled programs on first start.

## Design and share a lighting effect

Select a Direct-capable device, zone or group with 1–512 LEDs per zone. A group uses its largest zone as the template and scales the design to each smaller zone. Choose Paint an effect, pick a shape and paint individual LEDs, quarters or the full selection. You can also paint straight onto the device in the 3D view. Four colors starts a segmented design. Combine motion with up to 32 painted frames and smooth, linear or cut transitions. Duplicate a frame to edit it, then play the sequence. With Preview live on, paint LEDs or change the color to update hardware as you edit. The white outline marks the active LED. Only saving a library entry or exporting requires a name. Shape positions represent logical LED order. Splitters that mirror a signal share the same pixels.

Use Save effect to store a named design locally and Apply to restore it at login. Export writes a JSON file. Show folder opens ~/Luvra Effects with your desktop file manager. Import and Export start there and use the desktop portal when available. Use Import in the same place to add a design to the effect list. Use the remove icon and confirm to delete a library entry. Select a zone with the same LED count to use the design.

The mouse preview uses reported LED and zone names or a known device layout. Choose a layout manually for unknown mice. Compatible mice can sequence firmware effects with direction, duration and speed. Hardware loop uses the device firmware and may go dark on some units. Choose Loop for software playback. The mouse preview follows live software color commands and the running sequence clock. Firmware controls the colors and movement within each hardware step, so these are estimates.

Supported speaker lighting controllers appear automatically. For speakers wired to a controllable RGB header, select that header and choose Paint an effect → Speakers. The two rings share a single channel or split multiple channels in order. The preview cannot determine physical wiring. An analog audio connection supplies no lighting commands.

## Detection and recovery

The dashboard watches USB changes while open. Apply or restore previews and finish edits to allow automatic rescanning. A changed device order or reduced controller count can block automatic updates to protect your existing profile. A red warning points to a diagnostic prompt. Review it before sharing. No prompt is sent automatically.

Supported memory and mouse lighting receive periodic refreshes. Luvra renders Loop in software on the supported single-channel mouse to avoid a native playback dropout. Software cannot observe physical light output on write-only controllers. Firmware settings, access rules and fan mappings depend on the hardware. Leave unverified fan channels under firmware control. The desktop manages the window menu by default. Text fields use Qt's edit menu.
