# StoneCNC AI

Intelligent Stone Design & CNC Workflow — prototype.

## Phase 0.1
- Persian RTL responsive design workspace
- Starter 2D ornamental templates: frame, arch, flower, rosette, border, column
- Reference image import
- Project JSON export
- SVG geometry export
- Basic DXF stock-outline export

## Important limitations
This is a design-interface prototype, not a production CAM system. It does not generate machine-ready toolpaths or G-code, does not connect directly to a CNC controller, and does not convert photographs into 3D reliefs yet. The current DXF export contains only the rectangular stock outline; SVG contains the displayed 2D design. Never run machine code without a verified postprocessor, simulation, workholding/tool checks, and controller-specific review.

## Roadmap
1. Robust 2D geometry editor and complete DXF export
2. 3D relief modeling and mesh export
3. Rhino integration (RhinoCommon / Grasshopper)
4. CAM toolpath generation and simulation
5. Controller-specific postprocessors and safe machine integration
6. AI-assisted image/text-to-relief workflow

## Run
Open `index.html` in a modern desktop browser. No build step is required.


## Phase 0.3 — Engineering and CAM setup foundation
- Controller-neutral machine setup form (controller remains unknown until the operator identifies it)
- Machine type, axis count, machine model, work coordinate system and tool setup fields
- Basic readiness checks for stock dimensions, operation depth and tool diameter
- Local draft persistence in the browser
- Export of a versioned CAM setup JSON file and a plain-text engineering report
- Explicit block on machine-ready G-code until a machine-specific postprocessor is implemented and validated

### Controller and postprocessor policy
Mach3, NcStudio, Syntec, Siemens and Fanuc are listed as selectable controller families only. These are **not verified postprocessors**. A controller selection does not establish compatibility. Before enabling a postprocessor, collect the exact machine make/model, controller model and firmware, axis configuration, sample programs from the manufacturer, tool data, workholding and work-origin conventions; then validate against the real machine in a CAM simulation and controlled commissioning process.

The exported JSON is a setup record only. It does not contain toolpaths or G-code and must not be sent to a CNC controller.
