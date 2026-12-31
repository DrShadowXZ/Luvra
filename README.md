<div align="center">
  <img src="Luma.AppDir/luma.svg" width="86" alt="Luvra logo">
  <h1>Luvra</h1>
  <p>Paint your lights, tune your fans, and watch temperatures in one Linux desktop app.</p>
  <p>
    <a href="https://github.com/DrShadowXZ/Luvra/releases/tag/v1.0.0-rc.1"><strong>Download for Linux x86-64 ↗</strong></a>
    &nbsp; · &nbsp; <a href="docs/guide.md">User guide</a>
    &nbsp; · &nbsp; <a href="REVIEW.md">Build from source</a>
  </p>
  <p><a href="https://github.com/DrShadowXZ/Luvra/actions/workflows/test.yml"><img src="https://github.com/DrShadowXZ/Luvra/actions/workflows/test.yml/badge.svg" alt="Test status"></a></p>
  <img src="docs/overview.png" width="100%" alt="Luvra overview with quick colors, temperature graphs and cooling presets">
  <p><sub>Release candidate 1 &nbsp; · &nbsp; Screenshots use demo data</sub></p>
</div>

## Get started

Download **Luvra-1.0.0-x86_64.AppImage** from the [release page](https://github.com/DrShadowXZ/Luvra/releases/tag/v1.0.0-rc.1). That single file contains the app and its runtime. Open a terminal in the download folder and run as your desktop user.

```sh
chmod +x Luvra-1.0.0-x86_64.AppImage
./Luvra-1.0.0-x86_64.AppImage
```

Luvra runs offline without FUSE. It needs Bash, standard GNU tools, graphics drivers, fonts and executable temporary storage. The first launch installs a private runtime and user services. Background features use systemd and logind.

## Inside Luvra

| [![Lighting editor](docs/lighting.png)](docs/lighting.png) | [![Cooling curve](docs/cooling.png)](docs/cooling.png) |
|:---|:---|
| **Lighting** · Paint a single LED or a whole group. Preview changes as you work and animate up to 32 frames. | **Cooling** · Compare six presets or shape your own curve. Check temperatures and fan speeds as you tune. |
| [![Theme picker](docs/themes.png)](docs/themes.png) | [![Live dashboard](docs/overview.png)](docs/overview.png) |
| **Themes** · Pick from nine palettes. The interface changes independently of your lighting. | **Overview** · Follow live readings, switch presets and change all supported lights together. |

[Create and share an effect](docs/guide.md#design-and-share-a-lighting-effect) · [Set up hardware](docs/guide.md#set-up) · [Troubleshoot detection](docs/guide.md#detection-and-recovery)

## Before you take control

> [!IMPORTANT]
> Hardware support depends on drivers, permissions and controller capabilities. Leave fans under firmware control until you verify each output and its temperature sensor. Background presets require a verified mapping and preset files. Use the included Cooling studio for manual setup.

Some controllers briefly display their firmware colors at startup or after deep sleep. Software animations resume when the user service is available. [Read about startup and recovery](docs/guide.md#lighting-changes).

## Source and licenses

Luvra’s original code and artwork use the [MIT license](LICENSE). Bundled components retain their own licenses. The [release assets](https://github.com/DrShadowXZ/Luvra/releases/tag/v1.0.0-rc.1) include dependency sources, notices and checksums. See the [build and redistribution guide](REVIEW.md) for the complete set.

---

<div align="center">Developed by <a href="https://github.com/DrShadowXZ">DrShadowXZ</a></div>
