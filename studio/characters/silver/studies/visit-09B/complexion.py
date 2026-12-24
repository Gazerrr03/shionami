"""09B1. Preserve the existing facial paint and expressions under the new shading."""
from math import exp
import bpy as b
from mathutils import Vector as V

def warmth(depth=1.0, *, skin=None, blush=None):
    # Anchor the blush in undeformed head space, so it follows the cheek on the rig.
    head=b.data.objects['Head | integrated nose and lips']
    def center(name):
        ob=b.data.objects[name]
        return ob.matrix_world @ (sum((v.co for v in ob.data.vertices), V((0,0,0)))/len(ob.data.vertices))
    right=center('Eye | almond.R')
    left=center('Eye | almond.L')
    mouth=center('Lip | rest')
    mid=(left+right)*.5
    unit=(left-right).length
    axis=(left-right).normalized()
    down=(mouth-mid)
    down=(down-axis*down.dot(axis)).normalized()
    fore=down.cross(axis)
    mask=head.data.color_attributes.new(name='09B1 complexion',type='FLOAT_COLOR',domain='POINT')
    def bell(v,r):
        return exp(-(v/r)**2)
    for v in head.data.vertices:
        pos=(head.matrix_world@v.co-mid)/unit
        x,y,z=abs(pos.dot(axis)),pos.dot(down),pos.dot(fore)
        cheek=bell(x-.53,.32)*bell(y-.29,.24)
        nose=bell(x,.105)*bell(y-.55,.12)
        lid=bell(x-.49,.33)*bell(y+.016,.165)
        under=bell(x,.48)*bell(y-.96,.13)
        color=cheek+.69*nose+.48*lid+.25*under
        mask.data[v.index].color=(1-.014*color,1-.196*color,1-.149*color,1)
    def mul(tree,source,tint,amount=1):
        mix=tree.nodes.new('ShaderNodeMixRGB')
        mix.blend_type='MULTIPLY'
        mix.inputs[0].default_value=amount
        tree.links.new(source,mix.inputs[1])
        if isinstance(tint,tuple):mix.inputs[2].default_value=(*tint,1)
        else:tree.links.new(tint,mix.inputs[2])
        return mix.outputs[0]
    for name,tone in {'Porcelain':(.963,.776,.700),'Neck':(.915,.755,.699),
                      'Ear':(.958,.772,.71),'Rose':(.89,.535,.535),'Nose':(.878,.643,.606),
                      'Waterline':(.95,.82,.79)}.items():
        tree=b.data.materials['C · '+name].node_tree
        nodes=tree.nodes
        em=next(n for n in nodes if n.type=='EMISSION')
        # The painted undertone and cheek tint stay put as the head turns.
        # Keep directional shading independent so it won't deepen the nose shadow.
        amount=skin if skin is not None and name in ('Porcelain','Ear','Neck') else depth
        source=mul(tree,em.inputs[0].links[0].from_socket,tone,amount)
        if name=='Porcelain':
            attr=nodes.new('ShaderNodeVertexColor')
            attr.layer_name=mask.name
            source=mul(tree,source,attr.outputs['Color'],depth if blush is None else blush)
        if name in ('Porcelain','Ear','Neck'):
            # Gentle key from the window, in world space. Keep some light in shadow.
            geo=nodes.new('ShaderNodeNewGeometry')
            dot=nodes.new('ShaderNodeVectorMath')
            dot.operation='DOT_PRODUCT'
            tree.links.new(geo.outputs['Normal'],dot.inputs[0])
            dot.inputs[1].default_value=V((-.62,-.64,.45)).normalized()
            ramp=nodes.new('ShaderNodeValToRGB')
            a,d=ramp.color_ramp.elements
            a.position=0
            a.color=(.68,.63,.69,1)
            d.position=.96
            d.color=(1.080,1.062,1.051,1)
            tree.links.new(dot.outputs['Value'],ramp.inputs[0])
            source=mul(tree,source,ramp.outputs['Color'],depth)
        tree.links.new(source,em.inputs[0])
