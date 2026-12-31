# StoneCNC AI

**Intelligent Stone Design & CNC Workflow**  
Version 0.8.0 · Persian RTL web application

## Current capabilities

- Persian, right-to-left responsive design workspace.
- 2D ornamental starter geometry and editable SVG drawing.
- SVG export and preliminary DXF geometry export for supported SVG elements.
- Groq-powered vector design generation, refinement, variations and technical assistance through a Render-hosted Node.js API.
- API key kept on the server in Render environment variables; it is not stored in the browser UI.
- Three.js 3D solids generated directly from closed vector contours and open vector strokes; no forced rectangular backing plate.
- Binary STL export of the same vector-derived solid geometry shown in the 3D viewer, scaled in millimetres.
- Engineering CAM setup record with machine, controller, axis, work-coordinate, tool and feed fields.
- Local CAM draft persistence, readiness report, JSON setup export and text report export.
- Machine identity, axis compatibility, work coordinate system and tool type start in an explicit unknown state and must be selected by the operator.

## Deployment architecture

- Front end: GitHub Pages.
- AI/API back end: Render web service named stonecnc-ai-api.
- AI provider: Groq API, called from the server only.

Required server environment variable names:

- GROQ_API_KEY
- GROQ_MODEL (optional; the server has a default model)
- ALLOWED_ORIGINS (optional; controls browser origins allowed to call the API)

Never place API keys in index.html, browser storage, or a public repository.

## Run locally

1. Open index.html in a modern browser for the front-end workspace.
2. For AI features, install Node.js 20 or newer, run npm install, then npm start.
3. Set the required server-side Groq key in the local environment before starting the API.

## Manufacturing and safety limitations

This release is a design and engineering-setup foundation, **not a production CAM system**.

- It does not generate machine-ready toolpaths or G-code.
- It does not connect directly to or control a CNC machine.
- Listed controller families are identification choices, not verified post-processors.
- CAM JSON and text exports are setup records only. They must never be sent to a controller as machine code.
- STL output contains extruded vector-derived solids for CAD inspection; it is not a validated machining strategy or machine-ready CAM file.
- DXF export supports selected 2D SVG geometry and may approximate curves. Unsupported or transformed elements need inspection in a CAD application.
- Before machining, verify exact machine make/model, controller model and firmware, axis configuration, tool and stone compatibility, workholding, work origin, machine limits, CAM simulation and controller-specific post-processor output.

The CAM readiness panel is deliberately conservative: a selected controller family does not enable G-code generation. A machine-specific post-processor must be independently implemented, tested with manufacturer sample programs and validated through a controlled simulation and commissioning process.


## Phase 0.4 — Geometric toolpath preview

- Extracts supported SVG paths, circles, ellipses, rectangles, lines, polygons and polylines from the editable drawing.
- Scales drawing coordinates to entered stock dimensions in millimetres.
- Shows a plan-view tool envelope and centerline preview.
- Calculates centerline path length, point count and theoretical depth-pass count only when the operator enters a step-down value.
- Checks whether tool-radius plus operator-entered edge-clearance remains inside the stock boundary.
- Exports a JSON preview/report for review; saved projects can include the latest preview record.
- Includes browser-independent unit tests for edge margin, stock thickness, empty geometry and pass-count calculations.

### Explicit limits of Phase 0.4

This is **not a production toolpath generator**. It follows existing vector geometry as a centerline and does not apply cutter-radius compensation, pocketing, roughing, finishing, lead-in/out, ramping, tabs, fixture/clamp collision checks, travel-height planning, axis-limit checks, inverse-time control or machine kinematics. Transformed SVG groups and some compound/rounded shapes are skipped with warnings. No G-code or machine command is created. The JSON is a geometric preview record only and must not be sent to a CNC controller.


### Phase 0.4.1 — SVG transform support

- Applies standard 2D SVG transforms before converting vector geometry to millimetres: matrix, translate, scale, rotate, skewX and skewY.
- Supports transformed decorative petals and nested groups in parametric and AI-generated drawings.
- Unsupported or malformed transform syntax is reported and excluded instead of being guessed.
- Adds unit tests for transform parsing, composition, centered rotation and scaling.


## Phase 0.5 — 2D cutter-radius compensation preview

- Adds centerline, inside-contour and outside-contour preview modes.
- Applies a 2D polyline offset to closed contours using half the entered cutter diameter.
- Keeps user-entered edge clearance separate from cutter-radius compensation.
- Uses bounded miter joins and bevel fallback for excessively long corners.
- Checks original and offset contours for self-intersections and collapsed inward contours.
- Keeps open paths on the centerline and reports that inside/outside compensation is undefined for them.
- Stores compensation mode and distance in the JSON preview report.
- Adds automated tests for square inside/outside offsets, collapsed contours, self-intersection and open paths.

### Explicit limits of Phase 0.5

This is a **2D geometric compensation preview**, not a production cutter-compensation engine. It does not perform robust polygon boolean cleanup, offset all spline/NURBS curves natively, pocket clearing, lead-in/out, entry ramps, tabs, fixture collision detection, machine travel-limit checks or controller-specific cutter compensation. Complex or narrow offsets are rejected rather than automatically repaired. No G-code is generated.


## Phase 0.6 — Professional design direction controls
- Adds selectable art direction: Persian/Islamic, classical European, botanical arabesque, modern geometric and minimal luxury.
- Adds composition types: architectural panel, central medallion, arch/mihrab, capital, continuous border and free composition.
- Adds symmetry controls: automatic, 8-fold, 12-fold, 16-fold, bilateral and controlled asymmetry.
- Adds detail levels with bounded path-count targets to keep designs readable and stay within the Groq account's request-token budget.
- Sends the selected design profile to the API and builds the generation brief dynamically, avoiding the previous one-size-fits-all central-medallion prompt.
- Preserves the user's written brief as the subject-specific design requirement; selected styles guide the visual language rather than overriding the requested subject.
- The internal parametric fallback uses the selected symmetry and adjusts its scale/title as a best-effort local alternative; it is not a full substitute for the selected Groq composition profile.

These controls improve design direction and variety; they do not guarantee manufacturability. Every AI-generated vector drawing still requires geometry inspection and CAM simulation before machining.


## Phase 0.6.1 — Relief visibility and physical scale correction

- Hides the support block's flat top face so it can no longer occlude the recessed relief mesh.
- Makes the height-field relief surface the visible top skin for both engraving and raised work.
- Uses physical millimetre-to-world scaling for stock thickness and relief depth.
- Raises relief geometry and cuts engraving geometry down from the same top datum.
- Increases the height-field grid to 321 samples across the width and samples a 3×3 pixel neighborhood to preserve narrow strokes.
- Uses one shared height-map and scale module for the 3D viewer and STL export.
- Corrects STL width/thickness conversion for arbitrary entered stock dimensions.
- Adds automated tests for scale, mesh density, narrow strokes, relief direction and STL dimensions.

The 3D preview is a 2.5D height-field representation, not a full sculpting or machine-collision simulation system.

 
## Phase 0.7 — Editable vector element editor
- Select top-level vector objects and grouped starter ornaments by clicking them on the 2D canvas.
- Drag selected objects to reposition them in drawing coordinates.
- Duplicate and delete selected objects.
- Reorder selected objects to the front or back of the drawing stack.
- Rotate in 15-degree increments, mirror horizontally/vertically, and scale in 10-percent increments.
- Delete the current selection with Delete/Backspace and cancel selection with Escape.
- Selection outlines are editor-only and are removed from project, SVG and 3D-relief output.

The editor transforms vector elements/groups in 2D. It does not yet provide node-level Bézier handle editing or robust boolean union/subtraction.


## Phase 0.8 — Vector-to-solid 3D model

- Converts closed vector contours into extruded solid geometry.
- Detects nested contours as through-holes; deeper nested contours become separate solid islands.
- Converts open vector strokes into extruded ribbons using their stroke width.
- Uses the entered width, height and thickness in millimetres.
- The viewer displays vector-derived objects themselves: no rectangular support slab and no bitmap image painted onto a box.
- STL export is generated from the same 3D model group shown in the viewer.
- Raster images and SVG text nodes are not automatically converted into geometry; image-only designs show a warning instead of a fake solid.
- Overlapping solids are not automatically Boolean-unioned. Inspect the mesh in CAD/Rhino and validate it in CAM before machining.


## Phase 0.8.1 — Accessible vector selection
- Every direct vector object or preset group is marked as a focusable SVG control with an accessible Persian label.
- Selection supports pointer interaction, click activation, Enter/Space keyboard activation, and drag-to-move.
- Late-created AI/custom vector elements receive the same selection metadata automatically.
- Editor-only selection overlays stay excluded from 3D vector parsing and exported project/SVG geometry.

The editor remains object/group based. Individual Bézier anchor handles, boolean geometry operations, and automatic image-to-vector tracing are not included.


## Phase 0.8.2 — Element picker
- Adds an accessible dropdown listing every top-level editable vector object/group on the canvas.
- Selecting an item from the dropdown activates the same transform tools as clicking directly on the vector.
- New AI objects, presets, and custom shapes are registered automatically; list refreshes after insert/delete/duplicate/undo changes.
- Selection can be activated by pointer click or keyboard focus using Enter/Space.
