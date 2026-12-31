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
