
export function installGraphics(THREE, game) {

const {
    scene, renderer, camera,
    storm, funnel, clouds, car
} = game;

renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

scene.background = new THREE.Color(0x59666b);
scene.fog = new THREE.FogExp2(0x59666b,0.0008);

const clamp = (v,a,b) =>
    Math.max(a,Math.min(b,v));

let quality = "High";
let time = 0;

const config = {
    type:"Wedge",
    width:130,
    height:200,
    opacity:.95,
    wind:195,
    speed:18,
    direction:0,
    vortices:3
};

const presets = {
    "Rope":[12,230,95,0],
    "Cone":[75,220,145,0],
    "Stovepipe":[95,210,180,1],
    "Wedge":[180,200,230,3],
    "Multiple Vortex":[200,210,260,6],
    "Rain Wrapped":[160,220,210,3],
    "Elephant Trunk":[40,240,140,1],
    "Waterspout":[18,170,75,0],
    "Landspout":[15,160,85,0],
    "Satellite":[30,180,120,1]
};

const shapeIDs = Object.keys(presets);

// PROCEDURAL NOISE SHADER

const noiseCode = `
float hash(vec3 p){
    p=fract(p*0.3183099+0.1);
    p*=17.0;
    return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
}

float noise3(vec3 p){
    vec3 i=floor(p);
    vec3 f=fract(p);
    f=f*f*(3.0-2.0*f);

    return mix(
        mix(
            mix(hash(i),hash(i+vec3(1,0,0)),f.x),
            mix(hash(i+vec3(0,1,0)),
                hash(i+vec3(1,1,0)),f.x),f.y
        ),
        mix(
            mix(hash(i+vec3(0,0,1)),
                hash(i+vec3(1,0,1)),f.x),
            mix(hash(i+vec3(0,1,1)),
                hash(i+vec3(1,1,1)),f.x),f.y
        ),f.z
    );
}

float fbm(vec3 p){
    float n=0.0;
    float a=0.5;

    for(int i=0;i<4;i++){
        n+=noise3(p)*a;
        p=p*2.03+vec3(3.1,7.2,1.4);
        a*=0.5;
    }

    return n;
}
`;

// DENSE TORNADO CONDENSATION

const material = new THREE.ShaderMaterial({
    uniforms:{
        uTime:{value:0},
        uOpacity:{value:.95},
        uShape:{value:3},
        uWind:{value:195}
    },

    vertexShader:`
        uniform float uTime;
        uniform float uShape;
        varying vec3 vPosition;
        varying vec3 vNormal;
        varying vec3 vView;

        void main(){
            vec3 p=position;
            float h=clamp(p.y,0.0,1.0);
            float radius=1.0;

            if(uShape<0.5){
                radius=0.2+pow(h,3.0)*1.5;
            }else if(uShape<1.5){
                radius=0.15+h*1.2;
            }else if(uShape<2.5){
                radius=0.8+h*0.25;
            }else if(uShape>5.5 && uShape<6.5){
                radius=0.25+h*0.8;
                p.x+=sin(h*3.0)*0.65;
            }else{
                radius=0.85+h*0.4;
            }

            p.xz*=radius;

            p.x+=sin(h*5.0+uTime*0.4)*0.08;
            p.z+=cos(h*4.0+uTime*0.3)*0.08;

            float ripple=
                sin(h*45.0+uTime*2.0)*0.025;

            p.xz*=1.0+ripple;

            vPosition=p;

            vec4 mv=modelViewMatrix*vec4(p,1.0);

            vNormal=normalize(normalMatrix*normal);
            vView=normalize(-mv.xyz);

            gl_Position=projectionMatrix*mv;
        }
    `,

    fragmentShader:`
        uniform float uTime;
        uniform float uOpacity;
        uniform float uWind;

        varying vec3 vPosition;
        varying vec3 vNormal;
        varying vec3 vView;

        ${noiseCode}

        void main(){
            vec3 p=vPosition;

            float a=uTime*uWind*0.008;

            mat2 rot=mat2(
                cos(a),-sin(a),
                sin(a),cos(a)
            );

            p.xz=rot*p.xz;

            float n=fbm(
                p*vec3(7.0,19.0,7.0)
                +vec3(0.0,-uTime*0.4,0.0)
            );

            float bands=sin(
                p.y*60.0+
                n*12.0-uTime*2.0
            )*0.5+0.5;

            float density=
                smoothstep(0.12,0.7,n);

            vec3 dark=vec3(0.09,0.10,0.10);
            vec3 light=vec3(0.48,0.49,0.46);

            vec3 color=mix(
                dark,light,
                n*0.8+bands*0.15
            );

            color=mix(
                vec3(0.27,0.22,0.16),
                color,
                smoothstep(0.0,0.25,p.y)
            );

            float edge=abs(dot(
                normalize(vNormal),
                normalize(vView)
            ));

            float alpha=
                uOpacity*
                smoothstep(0.0,0.5,edge)*
                (0.45+density*0.55);

            gl_FragColor=vec4(color,alpha);
        }
    `,

    transparent:true,
    depthWrite:false,
    side:THREE.DoubleSide
});

const tornadoGroup = new THREE.Group();
scene.add(tornadoGroup);

const layers=[];

for(let i=0;i<5;i++){
    const geo=new THREE.CylinderGeometry(
        1,1,1,80,65,true
    );

    geo.translate(0,.5,0);

    const mesh=new THREE.Mesh(
        geo,material.clone()
    );

    mesh.renderOrder=3+i;

    tornadoGroup.add(mesh);
    layers.push(mesh);
}

funnel.visible=false;

// CLOUD TEXTURE

function cloudTexture(){
    const c=document.createElement("canvas");
    c.width=c.height=256;

    const ctx=c.getContext("2d");

    for(let i=0;i<110;i++){
        const x=128+(Math.random()-.5)*130;
        const y=128+(Math.random()-.5)*100;
        const r=20+Math.random()*65;

        const g=ctx.createRadialGradient(
            x,y,0,x,y,r
        );

        g.addColorStop(0,"rgba(255,255,255,.35)");
        g.addColorStop(1,"rgba(255,255,255,0)");

        ctx.fillStyle=g;
        ctx.fillRect(0,0,256,256);
    }

    return new THREE.CanvasTexture(c);
}

const smoke=cloudTexture();

clouds.forEach(c=>c.visible=false);

const cloudGroup=new THREE.Group();
scene.add(cloudGroup);

const stormClouds=[];

for(let i=0;i<150;i++){
    const m=new THREE.SpriteMaterial({
        map:smoke,
        color:new THREE.Color().setScalar(
            .22+Math.random()*.18
        ),
        transparent:true,
        opacity:.8,
        depthWrite:false
    });

    const s=new THREE.Sprite(m);

    s.scale.set(
        150+Math.random()*220,
        65+Math.random()*100,
        1
    );

    cloudGroup.add(s);

    stormClouds.push({
        sprite:s,
        angle:Math.random()*Math.PI*2,
        radius:40+Math.random()*500,
        height:Math.random()*70
    });
}

// GROUND DEBRIS CLOUD

const dust=[];

for(let i=0;i<100;i++){
    const sprite=new THREE.Sprite(
        new THREE.SpriteMaterial({
            map:smoke,
            color:0x655a48,
            opacity:.45,
            transparent:true,
            depthWrite:false
        })
    );

    scene.add(sprite);

    dust.push({
        sprite,
        angle:Math.random()*Math.PI*2,
        radius:.5+Math.random()*.7,
        height:Math.random()*12
    });
}

// SUCTION VORTICES

const subvortices=[];

for(let i=0;i<12;i++){
    const group=new THREE.Group();

    for(let j=0;j<14;j++){
        const sprite=new THREE.Sprite(
            new THREE.SpriteMaterial({
                map:smoke,
                color:0x625d53,
                transparent:true,
                opacity:.6,
                depthWrite:false
            })
        );

        sprite.position.y=j*2.5;

        sprite.scale.set(
            7+j*.6,8,1
        );

        group.add(sprite);
    }

    scene.add(group);
    subvortices.push(group);
}

// ASPHALT AND GRASS TEXTURES

function surfaceTexture(grass){
    const c=document.createElement("canvas");
    c.width=c.height=512;

    const ctx=c.getContext("2d");
    const img=ctx.createImageData(512,512);

    for(let i=0;i<img.data.length;i+=4){
        const n=Math.random()*35;

        img.data[i]=grass?45+n:40+n;
        img.data[i+1]=grass?65+n:42+n;
        img.data[i+2]=grass?30+n:44+n;
        img.data[i+3]=255;
    }

    ctx.putImageData(img,0,0);

    const texture=new THREE.CanvasTexture(c);

    texture.wrapS=THREE.RepeatWrapping;
    texture.wrapT=THREE.RepeatWrapping;
    texture.repeat.set(grass?180:2,grass?180:900);
    texture.colorSpace=THREE.SRGBColorSpace;

    return texture;
}

const asphalt=surfaceTexture(false);
const grass=surfaceTexture(true);

scene.traverse(o=>{
    if(!o.isMesh || !o.geometry) return;

    const p=o.geometry.parameters;

    if(o.geometry.type==="PlaneGeometry"){
        o.material.map=grass;
        o.material.color.set(0xffffff);
        o.material.needsUpdate=true;
    }

    if(p.width===13 && p.depth===8000){
        o.material.map=asphalt;
        o.material.color.set(0xffffff);
        o.material.roughness=.32;
        o.material.metalness=.1;
        o.material.needsUpdate=true;
    }
});

// INSTANCED ROADSIDE GRASS

const bladeGeo=new THREE.ConeGeometry(
    .12,.65,3
);

const bladeMat=new THREE.MeshStandardMaterial({
    color:0x52643a,
    roughness:1
});

const blades=new THREE.InstancedMesh(
    bladeGeo,bladeMat,9000
);

const dummy=new THREE.Object3D();

for(let i=0;i<9000;i++){
    const side=Math.random()<.5?-1:1;

    dummy.position.set(
        side*(8+Math.random()*65),
        .2,
        (Math.random()-.5)*1500
    );

    dummy.rotation.set(
        Math.random()*.3,
        Math.random()*6.28,
        Math.random()*.3
    );

    dummy.scale.setScalar(
        .5+Math.random()
    );

    dummy.updateMatrix();
    blades.setMatrixAt(i,dummy.matrix);
}

scene.add(blades);

// VEHICLE MATERIALS AND HEADLIGHTS

car.traverse(o=>{
    if(o.isMesh && o.material){
        o.material.roughness=.45;
        o.material.metalness=.35;
    }
});

for(const x of [-.95,.95]){
    const light=new THREE.SpotLight(
        0xffefd2,80,90,.4,.6,1.5
    );

    light.position.set(x,1,-2.8);
    light.target.position.set(x,0,-35);

    car.add(light);
    car.add(light.target);

    const lamp=new THREE.Mesh(
        new THREE.BoxGeometry(.55,.22,.08),
        new THREE.MeshStandardMaterial({
            color:0xffe6aa,
            emissive:0xffdba0,
            emissiveIntensity:2
        })
    );

    lamp.position.set(x,1.1,-2.8);
    car.add(lamp);
}

// RAIN

const rainCount=5000;

const rainArray=new Float32Array(
    rainCount*6
);

const rainGeo=new THREE.BufferGeometry();

rainGeo.setAttribute(
    "position",
    new THREE.BufferAttribute(rainArray,3)
);

const rain=new THREE.LineSegments(
    rainGeo,
    new THREE.LineBasicMaterial({
        color:0xaab9c1,
        transparent:true,
        opacity:.28
    })
);

rain.frustumCulled=false;
scene.add(rain);

const rainSeeds=Array.from(
    {length:rainCount},()=>({
        x:(Math.random()-.5)*180,
        y:Math.random()*90,
        z:(Math.random()-.5)*180
    })
);

// LIGHTNING

const lightningLight=new THREE.PointLight(
    0xcbdfff,0,1000,1
);

scene.add(lightningLight);

let flash=0;

// TORNADO LABORATORY UI

const panel=document.createElement("div");

panel.style.cssText=`
 position:fixed;
 top:5%;
 left:50%;
 transform:translateX(-50%);
 width:min(440px,94vw);
 max-height:90vh;
 overflow:auto;
 padding:20px;
 background:#101a24f5;
 color:white;
 border:1px solid #788a97;
 z-index:100;
 display:none;
 touch-action:pan-y;
 font-family:Arial,sans-serif;
`;

document.body.appendChild(panel);

function text(tag,value){
    const e=document.createElement(tag);
    e.textContent=value;
    panel.appendChild(e);
    return e;
}

function button(label,fn,parent=panel){
    const b=document.createElement("button");
    b.textContent=label;
    b.onclick=fn;
    parent.appendChild(b);
    return b;
}

function slider(label,key,min,max,step){
    const title=text(
        "p",label+": "+config[key]
    );

    const s=document.createElement("input");

    s.type="range";
    s.min=min;
    s.max=max;
    s.step=step;
    s.value=config[key];
    s.style.width="100%";

    s.oninput=()=>{
        config[key]=Number(s.value);
        title.textContent=label+": "+s.value;
    };

    panel.appendChild(s);
}

function renderLab(){
    panel.innerHTML="";

    text("h2","TORNADO LABORATORY");

    const select=document.createElement("select");

    shapeIDs.forEach(name=>{
        const o=document.createElement("option");

        o.value=name;
        o.textContent=name;

        select.appendChild(o);
    });

    select.value=config.type;

    select.onchange=()=>{
        config.type=select.value;

        const p=presets[config.type];

        config.width=p[0];
        config.height=p[1];
        config.wind=p[2];
        config.vortices=p[3];

        renderLab();
    };

    panel.appendChild(select);

    slider("Width (m)","width",5,1200,5);
    slider("Height (m)","height",50,800,10);
    slider("Wind (mph)","wind",30,350,5);
    slider("Opacity","opacity",0,1,.05);
    slider("Forward speed (mph)","speed",0,100,1);
    slider("Direction (degrees)","direction",0,359,1);
    slider("Suction vortices","vortices",0,12,1);

    text("h3","Graphics Quality");

    ["Low","Medium","High","Ultra"].forEach(q=>{
        button(q+(quality===q?" ✓":""),()=>{
            quality=q;
            renderLab();
        });
    });

    button("SPAWN TORNADO",()=>{
        storm.x=car.position.x+100;
        storm.z=car.position.z-300;

        storm.wind=config.wind;
        storm.radius=config.width/2;

        panel.style.display="none";
    });

    button("CLOSE",()=>{
        panel.style.display="none";
    });
}

function toggleLab(){
    const open=panel.style.display==="none";

    panel.style.display=open?"block":"none";

    if(open) renderLab();
}

button(
    "TORNADO LABORATORY",
    toggleLab,
    document.getElementById("menu")
);

const labButton=button("LAB [T]",toggleLab,document.body);

labButton.style.cssText=`
 position:fixed;
 left:10px;
 top:230px;
 z-index:15;
`;

document.addEventListener("keydown",e=>{
    if(e.key.toLowerCase()==="t"&&!e.repeat){
        toggleLab();
    }
});

// GRAPHICS UPDATE

let previousStormZ=storm.z;
let previousStormX=storm.x;

function tick(dt,playing){
    if(!playing) return;

    time+=dt;

    // Replace the original fixed storm movement.
    const angle=config.direction*Math.PI/180;

    storm.x=previousStormX+
        Math.sin(angle)*config.speed*.44704*dt;

    storm.z=previousStormZ-
        Math.cos(angle)*config.speed*.44704*dt;

    previousStormX=storm.x;
    previousStormZ=storm.z;

    storm.radius=config.width/2;

    tornadoGroup.position.set(
        storm.x,0,storm.z
    );

    const layerCount=
        quality==="Low"?2:
        quality==="Medium"?3:5;

    layers.forEach((m,i)=>{
        m.visible=i<layerCount;

        const r=config.width/2*(1-i*.075);

        m.scale.set(r,config.height,r);

        m.material.uniforms.uTime.value=
            time*(1+i*.07);

        m.material.uniforms.uOpacity.value=
            config.opacity*.65;

        m.material.uniforms.uShape.value=
            shapeIDs.indexOf(config.type);

        m.material.uniforms.uWind.value=storm.wind;
    });

    cloudGroup.position.set(
        storm.x,config.height,storm.z
    );

    stormClouds.forEach((c,i)=>{
        c.sprite.visible=
            i<(quality==="Low"?45:
               quality==="Medium"?85:150);

        const a=c.angle+time*.035;

        c.sprite.position.set(
            Math.cos(a)*c.radius,
            c.height,
            Math.sin(a)*c.radius
        );
    });

    dust.forEach((d,i)=>{
        const a=d.angle+time*.8;
        const r=config.width/2*d.radius;

        d.sprite.position.set(
            storm.x+Math.cos(a)*r,
            d.height,
            storm.z+Math.sin(a)*r
        );

        d.sprite.scale.set(
            config.width*.35+8,
            12+d.height,
            1
        );

        d.sprite.visible=
            i<(quality==="Low"?30:100);
    });

    subvortices.forEach((v,i)=>{
        v.visible=i<config.vortices;

        const a=time*.9+i*6.28/
            Math.max(1,config.vortices);

        const r=config.width*.32;

        v.position.set(
            storm.x+Math.cos(a)*r,
            0,
            storm.z+Math.sin(a)*r
        );
    });

    const distance=Math.hypot(
        car.position.x-storm.x,
        car.position.z-storm.z
    );

    const intensity=clamp(
        1-distance/650,0,1
    );

    scene.fog.density=
        .0008+intensity*
        (config.type==="Rain Wrapped"?.012:.004);

    rain.visible=intensity>.05;

    const count=quality==="Low"?700:
        quality==="Medium"?2000:5000;

    rainGeo.setDrawRange(0,count*2);

    for(let i=0;i<count;i++){
        const p=rainSeeds[i];

        p.y-=dt*32;
        p.x+=dt*intensity*12;

        if(p.y<0)p.y=90;
        if(p.x>90)p.x=-90;

        const j=i*6;

        rainArray[j]=car.position.x+p.x;
        rainArray[j+1]=p.y;
        rainArray[j+2]=car.position.z+p.z;

        rainArray[j+3]=rainArray[j]+.5*intensity;
        rainArray[j+4]=p.y+1.5;
        rainArray[j+5]=rainArray[j+2]+.15;
    }

    rainGeo.attributes.position.needsUpdate=true;

    if(Math.random()<dt*.12){
        flash=1;

        lightningLight.position.set(
            storm.x,config.height*.8,storm.z
        );
    }

    flash=Math.max(0,flash-dt*5);

    lightningLight.intensity=flash*180000;

    renderer.toneMappingExposure=
        1.05+flash*.6;

    blades.count=
        quality==="Low"?1500:
        quality==="Medium"?4000:9000;
}

return {
    tick,
    config,
    toggleLab,
    syncStorm(){
        previousStormX=storm.x;
        previousStormZ=storm.z;
    }
};

}
