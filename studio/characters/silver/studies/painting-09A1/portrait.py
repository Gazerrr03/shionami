import bpy as b

def calibrate():
    # Calibrate painted colours locally; leave the exposure and lamps alone.
    for m in b.data.materials:
        if not m.use_nodes:continue
        for node in list(m.node_tree.nodes):
            if node.type!='EMISSION':continue
            if m.name in ('C · Porcelain','C · Ear','C · Neck'):
                node.inputs['Strength'].default_value=1.63
                tint=m.node_tree.nodes.new('ShaderNodeMixRGB')
                tint.blend_type='MULTIPLY'
                tint.inputs[0].default_value=1
                tint.inputs[2].default_value=(1.12,.94,.89,1)
                m.node_tree.links.new(node.inputs[0].links[0].from_socket,tint.inputs[1])
                m.node_tree.links.new(tint.outputs[0],node.inputs[0])
            elif m.name=='C · Rose':node.inputs[1].default_value=1.13
            elif 'Fibre' in m.name:node.inputs[1].default_value*=1.23
            elif m.name in ('C · Pearl','C · Amethyst','C · Light'):node.inputs[1].default_value=1.36
