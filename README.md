<div align="center">
  <img src="Luma.AppDir/luma.svg" width="86" alt="Luvra logo">
  <h1>Luvra</h1>
  <p>Paint your lights, tune your fans, and watch temperatures in a 3D Linux desktop app.</p>
  <p>
    <a href="https://github.com/DrShadowXZ/Luvra/releases"><strong>Linux x86-64 releases ↗</strong></a>
    &nbsp; · &nbsp; <a href="docs/guide.md">User guide</a>
    &nbsp; · &nbsp; <a href="REVIEW.md">Build from source</a>
  </p>
  <p><a href="https://github.com/DrShadowXZ/Luvra/actions/workflows/test.yml"><img src="https://github.com/DrShadowXZ/Luvra/actions/workflows/test.yml/badge.svg" alt="Test status"></a></p>
  <img src="docs/rig.jpg" width="100%" alt="The Rig scene with a 3D computer, keyboard, mouse, headset and speakers in their real colors">
  <p><sub>Screenshots use demo data</sub></p>
</div>

## Get started

Download the file that ends in **-x86_64.AppImage** from the [latest release](https://github.com/DrShadowXZ/Luvra/releases/latest). That single file contains the app and its runtime. Open a terminal in the download folder and run as your desktop user.

```sh
chmod +x Luvra-*-x86_64.AppImage
./Luvra-*-x86_64.AppImage
```

The 3D scenes start with version 1.1.0. Version 1.0.0 has the earlier flat dashboard.

Luvra runs offline without FUSE. It needs Bash, standard GNU tools, graphics drivers, fonts and executable temporary storage. The first launch installs a private runtime and user services. Background features use systemd and logind.

## Six scenes

Each scene is a complete 3D interface with its own controls. Press **Scenes** in the corner of the window to switch. Your lights, fans and profiles stay as they are.

| [![Rig scene](docs/rig.jpg)](docs/rig.jpg) | [![Console scene](docs/console.jpg)](docs/console.jpg) |
|:---|:---|
| **Rig** · Your computer in a dark studio. Click a part to light it. | **Console** · A mixing desk with knobs, pads and faders you can turn and push. |
| [![Halo scene](docs/halo.jpg)](docs/halo.jpg) | [![Room scene](docs/room.jpg)](docs/room.jpg) |
| **Halo** · A wall of rings. Every device waits in front of it. | **Room** · A desk in the evening. Lamps, records and posters are the controls. |
| [![Swarm scene](docs/swarm.jpg)](docs/swarm.jpg) | [![Singularity scene](docs/singularity.jpg)](docs/singularity.jpg) |
| **Swarm** · Thousands of points of light that become your devices. | **Singularity** · A black hole. Each ring around it is one of your devices. |

## Inside Luvra

| [![Cooling in the Rig scene](docs/cooling.jpg)](docs/cooling.jpg) | [![Scene picker](docs/scenes.jpg)](docs/scenes.jpg) |
|:---|:---|
| **Cooling** · Compare six presets or shape your own curve. The fans in the scene turn faster when the real ones do. | **Scenes and themes** · Change the whole interface with one button and pick from nine color themes. |

- **Lighting** · Paint a single LED or a whole group, in the panel or on the 3D model. Preview changes as you work and animate up to 32 frames.
- **Your hardware** · Scenes draw only the lighting devices that are connected and ready. The computer has an air cooler unless Luvra detects a water cooler.

[Create and share an effect](docs/guide.md#design-and-share-a-lighting-effect) · [Set up hardware](docs/guide.md#set-up) · [Troubleshoot detection](docs/guide.md#detection-and-recovery)

## Before you take control

> [!IMPORTANT]
> Hardware support depends on drivers, permissions and controller capabilities. Leave fans under firmware control until you verify each output and its temperature sensor. Background presets require a verified mapping and preset files. Use the included Cooling studio for manual setup.

Some controllers briefly display their firmware colors at startup or after deep sleep. Software animations resume when the user service is available. [Read about startup and recovery](docs/guide.md#lighting-changes).

## Source and licenses

Luvra’s original code and artwork use the [MIT license](LICENSE). Bundled components retain their own licenses. The [release assets](https://github.com/DrShadowXZ/Luvra/releases/latest) include dependency sources, notices and checksums. See the [build and redistribution guide](REVIEW.md) for the complete set.

---

<div align="center">Developed by <a href="https://github.com/DrShadowXZ">DrShadowXZ</a></div>
