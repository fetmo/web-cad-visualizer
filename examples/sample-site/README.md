# Sample site — fictional reference dataset

This directory holds the **acceptance fixture** used throughout development
(CONCEPT.md §14). Everything here is **invented**. There are no real places,
streets, house numbers, or real coordinates anywhere in this project.

## Files

| File                 | Description                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| `local.json`         | A purely local metric sketch (no CRS). All coordinates are meters in an arbitrary local frame.           |
| `georeferenced.json` | The same site expressed in a neutral projected CRS (`EPSG:25832`) with a **synthetic, non-real** origin. |

## The site

A rectangular **parcel** (40 m × 30 m) containing:

- **Main house** — a planned 2-storey building (12 m × 9 m) with a gable roof,
  a front entrance door, and a rear window.
- **Garden shed** — an existing single-storey building (4 m × 3 m) with a flat roof.
- **Access lane** — a context `surface` placed outside the parcel (streets and
  other context objects may lie outside the parcel boundary; see CONCEPT.md §3).

## Georeferenced variant

`georeferenced.json` shifts every coordinate by a **round, arbitrary origin**
(`originEN = [500000, 5700000]`) and tags the model with CRS `EPSG:25832`. The
origin is a synthetic placeholder chosen only to exercise the georeferencing
code path — it is **not** a real-world location and must not be treated as one.
