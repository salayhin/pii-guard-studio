# 06: Each Profile can turn the Model on or off

**What to build:** in Rules, each Profile has a "Use Model" switch, and Organization and Location appear as types with their own Minimum confidence and Replacement style. GDPR and HIPAA have it on; PCI DSS and Internal sharing off. Imported Profiles without the setting default to off.

**Blocked by:** 02 ("Mask text" finds a bare name with the bundled Model)

**Status:** done (clicked through 2026-12-11: with Use Model off, Mask text returned at once with no Model Detections and no pill. Built-ins saved before the Model got Organization and Location off, fixed in `init` with `src/store/upgrade.test.ts`)

- [x] Turning the switch off makes Mask text skip the Model entirely (no wait, no Model Detections)
- [x] Organization and Location rows show in Rules and their settings change the output
- [x] Exported Profiles include the switch; importing one without it gives off; existing saved Profiles keep working after the update _(`upgradeProfile` on load and import: missing types come in off; built-ins saved before the Model keep their default; a non-boolean switch is rejected)_
- [x] Fake replacement gives a made-up organization or place in the text's language
