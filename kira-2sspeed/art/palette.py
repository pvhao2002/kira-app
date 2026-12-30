"""Materials of vehicles and riders. The order is the material number in the files; src/view/vehicle.ts has the same list."""
# name: (sRGB colour, roughness, metal, clear coat, glow)
PALETTE = {
    'paint': (0xffffff, 0.35, 0.35, 1.0, 0), 'paint2': (0x24272c, 0.42, 0.3, 0.8, 0), 'black': (0x16171a, 0.55, 0, 0, 0),
    'matte': (0x24262a, 0.85, 0, 0, 0), 'rubber': (0x17171a, 0.92, 0, 0, 0), 'chrome': (0xdfe3e8, 0.12, 1, 0, 0),
    'alloy': (0x9aa0a8, 0.32, 1, 0, 0), 'steel': (0x6d727a, 0.45, 1, 0, 0), 'dark': (0x33363c, 0.4, 0.8, 0, 0),
    'glass': (0x0b0e12, 0.05, 0, 1.0, 0), 'lens': (0xe8eef4, 0.08, 0.2, 1.0, 0), 'head': (0xfff6e6, 0.3, 0, 0, 1),
    'tail': (0xc3140f, 0.15, 0, 1.0, 1), 'amber': (0xe8820c, 0.2, 0, 1.0, 0), 'seat': (0x1c1b1c, 0.6, 0, 0, 0),
    'leather': (0x6b4a33, 0.5, 0, 0, 0), 'plate': (0xf4f5f2, 0.5, 0, 0, 0), 'brake': (0xb01a16, 0.4, 0.2, 0.5, 0),
    'skin': (0xc78f6b, 0.6, 0, 0, 0), 'hair': (0x14100e, 0.66, 0, 0.04, 0), 'jacket': (0xffffff, 0.8, 0, 0, 0),
    'jeans': (0x2b3a50, 0.95, 0, 0, 0), 'shoe': (0xe6e4de, 0.7, 0, 0, 0), 'helmet': (0xffffff, 0.3, 0, 1.0, 0),
    'mask': (0x9fc0d8, 0.9, 0, 0, 0), 'visor': (0x15181c, 0.06, 0.1, 1.0, 0), 'zip': (0x3a3d42, 0.5, 0.5, 0, 0),
    'inside': (0x0c0c0e, 0.95, 0, 0, 0), 'window': (0x0b0e12, 0.03, 0, 1.0, 0), 'rib': (0x808080, 0.95, 0, 0, 0),
    'tips': (0x14100e, 0.66, 0, 0.04, 0),
    # What the driver of guests.py on this vehicle wears besides the jacket: the game sets the colours, see people/own.json.
    **{f'own{i}': (0x808080, 0.85, 0, 0, 0) for i in range(1, 9)},
}
NAMES = list(PALETTE)
