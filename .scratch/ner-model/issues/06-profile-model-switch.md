# 06: Each Profile can turn the Model on or off

**What to build:** in Rules, each Profile has a "Use Model" switch, and Organization and Location appear as types with their own Minimum confidence and Replacement style. GDPR and HIPAA have it on; PCI DSS and Internal sharing off. Imported Profiles without the setting default to off.

**Blocked by:** 02 ("Mask text" finds a bare name with the bundled Model)

**Status:** ready-for-agent

- [ ] Turning the switch off makes Mask text skip the Model entirely (no wait, no Model Detections)
- [ ] Organization and Location rows show in Rules and their settings change the output
- [ ] Exported Profiles include the switch; importing one without it gives off; existing saved Profiles keep working after the update
- [ ] Fake replacement gives a made-up organization or place in the text's language
