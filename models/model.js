import * as THREE from 'three/webgpu';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import PI from 'https://aeoq.github.io/pointer-interaction.mjs';

class Model {
    static observer = new IntersectionObserver(entries => entries.forEach(async en => {
        let M = en.target.Model;
        en.isIntersecting ? 
            M.debounce || (await M.execute()) && (M.debounce = setTimeout(() => M.debounce = false, 1000)) : 
            M.debounce || M.dispose();
    }), {rootMargin: '0px 10000px 0px 10000px', threshold: .01});

    #type; #animation;
    constructor(data, options = {}) {
        Object.assign(this, options);
        if (Array.isArray(data)) {
            this.beys = data.map(parts => Model.Bey.create(this, parts));
            this.#type = 'bey'; 
        } else { //map
            [this.Part, this.code] = data.entries().next().value;
            this.Part = PARTS.at(this.Part);
            this.#type = Array.isArray(this.code) ? 'list' : 'part';
        }
        this.prepare.canvas(this.#type == 'list' && Q('#models canvas') || options.canvas);
    }
    prepare = {canvas: canvas => {
        this.#type == 'list' && canvas?.parentElement.append(...this.code.map(c => E('code', c)));
        let props = {
            ...this.canvas ? {style: {width: this.canvas.style.width}} : {},
            ...this.#type == 'part' ? {classList: this.Part.subcomp, title: this.code} : {}
        };
        Model.observer.observe(canvas = canvas ? E(canvas).set(props) : E('canvas', props));
        return this.canvas = Object.assign(canvas, {Model: this});
    }}
    async execute () {
        await this.setup.scene();
        if (this.#type == 'list') {
            this.setup.camera(this.code.length); // priority
            this.models = (await this.fetch()).filter(Boolean);
            this.list.resize().reorder().events();
        } else {
            this.setup.camera();
            this.#animation ?? this.#animate();
            if (this.#type == 'part')
                this.fetch();
            else if (this.#type == 'bey')
                await Promise.all(this.beys.map((pr, i) => pr.then(Bey => this._scene.add(Bey.group) && Bey.assemble(i))))
                .then(Beys => (this.beys = Beys) && this.beys[0].focus());
        }
        this.onExecuted?.();
    }
    setup = {
        scene: async (H = this.canvas.parentElement.clientHeight) => {
            this._renderer = new THREE.WebGPURenderer({antialias: true, canvas: this.canvas});
            this._renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            this._renderer.setSize(H * (this.#type == 'list' ? this.code.length : 1), H);
            await this._renderer.init();
            this._scene = new THREE.Scene().add(
                new THREE.AmbientLight(0xffffff, 0.2),
                ...[[0,5,0], [0,-5,0], [-1,1,5], [1,-1,-5]].map((point, i) => {
                    let light = new THREE.DirectionalLight(0xffffff, 2 + i % 2);
                    light.position.set(...point);
                    return light;
                })
            );
        },
        camera: count => {
            if (this.#type == 'list') { // list initial & subsequent
                this._renderer.setSize(...[count, 1].map(d => d * this.canvas.parentElement.clientHeight));
                this._camera ??= new THREE.OrthographicCamera();
                this._camera.right = count * 2 - 1;
                this._camera.position.z = 100;
                return this._camera.updateProjectionMatrix();
            } 
            if (count == null) { // part bey initial
                this._camera = new THREE.PerspectiveCamera();
                this._camera.position.set(...this.#type == 'part' ? [0,0,3] : [0,22,188]); // while loading beys
                this._orbit = new OrbitControls(this._camera, this.canvas);
                return this._orbit.enableDamping = true; 
            } // bey subsequent
            ['x','y','z'].forEach(a => (this._orbit.target[a] += count[a] ?? 0, this._camera.position[a] += count[a] ?? 0));
            Object.keys(count).length === 1 || this._orbit.pan(0, 20); // spread: y only
        },
    } 
    fetch = (P = this.Part, code = this.code, mode) => Promise.all([Model.repaintable(P) ?
        this.#type == 'list' ?
            Model.fetch(P).then(m => code.map((_, i) => i === 0 ? m : SkeletonUtils.clone(m))) : 
            Model.fetch(P) :
        this.#type == 'list' ?
            code.map((c, i) => Model.fetch(P, c).then(m => this.adjust.for.list(m, {i})).catch(er => this.catch(P, c, er))) : 
            Model.fetch(P, code, mode)
    ].flat()).then(model => {
        let [models, codes] = [model, code].map(_ => [_].flat(9));
        models = models.map((m, i) => {
            let colors = Model.COLORS[P.subcomp][codes[i]?.replace('-', '')];
            if (!m || P.group != 'hasbro' && !colors) 
                if (this.#type == 'part') throw('NoColor'); else return null;
            Model.repaintable(P) && this.adjust.paint(m, colors, true);
            this.adjust.for[this.#type]?.(m, {i, colors});
            return m;
        });
        return this.#type == 'list' ? models : models[0];
    }).catch(er => this.catch(P, code, er))

    static fetch = ({subcomp: comp, abbr, group}, code, mode) => new Promise((res, rej) => Model.loader.load('//beyblade-x-models.pages.dev/' + 
        (code ? `${code.replace('-', '')}/${comp}${mode || ''}` : `_${group == 'hasbro' ? group : comp}/${abbr}`) + '.glb', 
        gltf => res(gltf.scene), null, er => rej(er)
    ))
    catch = (P, code, er) => `${er}`.includes('404') || er == 'NoColor' ? this.on404?.(this) : console.error(P, code, er)    
    static repaintable = P => ['ratchet', 'bit', 'assist'].includes(P.subcomp) && !P.attr?.has('fused')
    adjust = {
        for: {
            part: model => this._scene.add(this.group = this.adjust.transform(model)),
            list: (model, {i, colors}) => {
                colors && (model.$codeNode = E(this.canvas.parentElement.children[i + 1]).set({dataset: {
                    colors, hue: colors[0] ? Model.get.hue(`#${colors[0].slice(0, 6)}`) : null
                }}));
                if (model.scale.x !== 1) return;
                this._scene.add(this.adjust.transform(model, {scale: .8, x: i * 2}));
                colors || this.#render();
                return model;
            }
        },
        paint: (model, colors, clone) => model.traverse(child => {
            let mat = child.material;
            if (!mat || mat.name.includes('metal')) return;
            if (model.name == 'assist')
                child.material = Model.paint(mat, child.name.includes('01') && colors[1] || colors[0], clone); 
            else if (model.name == 'ratchet')
                ['01', '04'].forEach((no, i) => mat.name.includes(no) && (child.material = Model.paint(mat, colors[i], clone))); 
            else if (model.name == 'bit') {
                let {true: [tip] = [], false: others} = Object.groupBy(colors, c => c.startsWith('!'));
                child.material = Model.paint(mat, child.name.includes('02') && others[1] || others[0], clone);
                tip && child.name.includes('01') && /bit\d$/.test(mat.name) 
                    && (child.material = Model.paint(mat, tip.slice(1, 7), clone));
            }
        }),
        transform: (model, {scale, x} = {scale: 1}) => {
            model.updateMatrixWorld();
            let {side, center} = Model.get.dimension(model);
            Object.assign(model.rotation, Model.rotate[this.Part.subcomp] ?? Model.rotate.blade);
            model.scale.multiplyScalar(scale *= 2 / side * (Model.scale[this.Part.subcomp] ?? 1));
            model.position.set(x ?? 0, 0, 0).sub(center.multiplyScalar(scale).applyEuler(model.rotation));
            return model;
        }
    }
    static paint (material, color, clone, alpha) {
        [color, alpha] = color.match(/.{1,6}/g);
        return Object.assign(clone ? material.clone() : material, {
            color: new THREE.Color(`#${color}`), 
            transparent: !!alpha, opacity: alpha ? Math.max(.4, parseInt(alpha, 16) / 256 - .2) : 1,
            side: alpha ? THREE.DoubleSide : THREE.FrontSide,
            depthWrite: true // essential for bey
        });
    }
    list = {
        resize: () => {
            E(this.canvas.parentElement).set({'--count': this.models.length});
            this.setup.camera(this.models.length);
            return this.list;
        },
        reorder: (by = Q('#models input:checked')?.name) => {
            (by == 'hue' ? this.models.toSorted((m, n) => m.$codeNode.dataset.hue - n.$codeNode.dataset.hue) : this.models)
            .forEach((m, i) => m.position.x = m.$codeNode.style.order = i * 2);
            requestAnimationFrame(this.#render); // essential for non-repaintables
            return this.list;
        },
        events: () => {
            this.canvas.onclick = ev => {
                ev.stopPropagation();
                let {x, width: w} = this.canvas.getBoundingClientRect();
                let i = Math.floor((ev.clientX - x) / w * this.models.length);
                this.onclick([...this.canvas.parentElement.children].slice(1).find(code => parseInt(code.style.order) / 2 === i));
            }
            PI.events([[this.canvas.parentElement, {scroll: {x: true}}]]);
        }
    }
    bey = {focus: center => this.setup.camera(new O(center).minus(this._orbit.target))}
    #animate (t) {
        this.#animation = requestAnimationFrame(t => this.#animate(t));
        this._orbit?.update();
        if (this.bey.focused) { // wait until assembled
            this.animate.decay();
            this.beys.length === 1 && this.animate.orbit(t);
            this.beys.forEach(bey => bey.transform({explodeΔ: this.explodeΔ, spinΔ: this.spinΔ}));
            this.explodeΔ && this.setup.camera({y: this.explodeΔ * (this.bey.focused.size - 1) / 2});
        } else
            this.#type == 'part' && (this.spinΔ != null) && (this.group.rotation.y += this.spinΔ);
        this.#render();
        this.capture &&= this.canvas.toBlob(blob => E('a', {download: '3D陀螺.png', href: URL.createObjectURL(blob)}).click());
    }
    animate = {
        timePoints: Object.assign(new Map(), {start: performance.now()}),
        decay: (item, now = performance.now()) => item ?
            {from: v0 => ({to: v1 => ({over: dur => 
                this.animate.timePoints.set(item, {t0: now, v0: v0 == null ? this[item] ?? 0 : this[item] = v0, v1, dur})
            })})} :
            this.animate.timePoints.forEach(({t0, v0, v1, dur}, item) => {
                let k = item == 'explode' ? 1/200 : 1/2000;
                let updated = v0 + (v1 - v0) * (1 - Math.exp((now - t0) * -k)) / (1 - Math.exp(dur * 1000 * -k));
                [this[`${item}Δ`], this[item]] = [updated - (this[item] ?? v0), updated];
                Math.abs(v1 - this[item]) < k * 2 &&
                    this.animate.timePoints.delete(item) && ([this[`${item}Δ`], this[item]] = [0, v1]);
            }),
        orbit: t => {
            let angle = this.angle = (this.angle ?? 0) + .01;//(t - this.animate.timePoints.start) / 2000;
            this._camera.position.set(Math.cos(angle) * 200, Math.sin(angle) * 200, 0);
        }
    }
    #render = () => this._renderer.render(this._scene, this._camera)
    dispose () {
        if (!this.canvas.dataset.engine) return;
        this.#animation &&= cancelAnimationFrame(this.#animation);
        this._scene?.traverse(Model.dispose);
        this.#dispose('_camera', '_orbit', '_renderer');
        Model.observer.unobserve(this.canvas);
        this.canvas.replaceWith(this.prepare.canvas());
    }
    #dispose = (...items) => items.forEach(item => Model.dispose(typeof item == 'string' ? this[item] : item))
    static dispose = (item = {}) => [...Object.values(item.material ?? {}), item.material, item.geometry, item]
        .forEach(item => typeof item?.dispose == 'function' && item.dispose())

    static get = {
        dimension (group, regexp) {
            let box = new THREE.Box3().setFromObject(regexp && Model.get.child(group, regexp) || group);
            let sides = box.getSize(new THREE.Vector3());
            return {
                height: sides.y, y: {min: box.min.y, max: box.max.y},
                side: Math.max(...Object.values(sides)), center: box.getCenter(new THREE.Vector3())
            };
        },
        child: (group, regexp, match) => group.traverse(child => match ||= regexp.test(child.name) && child) ?? match,
        hue: color => (({h, s}) => [s > .1 ? h.toFixed(4) : 1])(new THREE.Color(color).getHSL({}))
    }
    static scale = {chip: 0.9}
    static rotate = {
        blade: {x: Math.PI/2, y: Math.PI},
        ratchet: {x: -Math.PI/3},
        bit: {x: -Math.PI/6, z: -Math.PI/12}
    }
    static meta = {}
    static {
        (async () => Model.COLORS ||= await (await fetch('//beyblade-x-models.pages.dev/colors.json')).json())();
        const draco = new DRACOLoader();
        draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
        Model.loader = new GLTFLoader();
        Model.loader.setDRACOLoader(draco);
        Model.meta.CXX = new Set(['over', 'metal']);
        Model.meta.CX = new Set(['chip', ...Model.meta.CXX, 'main', 'assist']);
    }
}
Model.Bey = class extends Map {
    static create = (M, parts) => Promise.allSettled(
        parts.map(async ([P, {code, ...rest}]) => ({model: await M.fetch(P, code), Part: P, code, ...rest}))
    ).then(results => new Model.Bey(M, results.map(({value}) => value).filter(Boolean)))
    constructor(M, fetched) {
        super();
        this.Model = M, this.group = new THREE.Group();
        this.deliverables = {}; // rest: adjust
        fetched.forEach(({model, Part, ...rest}) => this.set(Part.subcomp, new Model.BeyPart(this, model, {Part, ...rest})));
    }
    async swap (P, code, props) { // props: {code} when single part swap
        let model = typeof code == 'object' ? code : await this.Model.fetch(P, code);
        if (!model) return Promise.reject();
        let BP = new Model.BeyPart(this, model, {Part: P, code, ...props});

        let ifFused = comp => comp ? this.get(comp)?.fused && comp : BP.fused;
        let removal = P.subcomp == 'blade' ? new Set(Model.meta.CX) : new Set();
        if (Model.meta.CX.has(P.subcomp)) {
            P.subcomp == 'main' ? removal = new Set(Model.meta.CXX) : Model.meta.CXX.has(P.subcomp) && removal.add('main');
            removal.add('blade');
        } else if (P.subcomp == 'blade' && ifFused())
            removal.add('ratchet').add(ifFused('bit'));
        else if (P.subcomp == 'bit' && ifFused())
            removal.add('ratchet').add(ifFused('blade'));
        else if (P.subcomp == 'ratchet')
            removal.add(ifFused('blade')).add(ifFused('bit'));
        removal.add(P.subcomp).forEach(c => this.get(c)?.remove());
        this.set(P.subcomp, BP);
        props && this.assemble(); // single part swap
        return BP;
    }
    assemble (i) {
        let position = typeof i == 'number' ? Model.Bey.place[i] : this.group.position.clone(); // relocate
        if (!this.get('bit')) return this.transform(position) ?? this;
        let BA = new Model.BeyAssembly(this).place('bit').stack().place('ratchet').stack();
        this.get('blade') ?
            BA.place('blade') :
        this.get('main') ? 
            BA.place('assist').stack().place('main').place('chip') :
            BA.place('assist').stack().place('metal').place('over').place('chip');
        this.exploded = false;
        i == null ? this.compute(position).focus() : this.transform(position);
        return this;
    }
    transform ({explodeΔ, spinΔ, ...position}) {
        if (explodeΔ || this.Model.explode && !this.exploded) {
            ['ratchet', 'blade', 'assist', 'main', 'metal', 'over', 'chip'].filter(c => this.get(c)?.model)
            .forEach((c, i) => this.get(c).model.position.y += (i + 1) * (explodeΔ || this.Model.explode));
            this.exploded = this.Model.explode > 1;
        }
        spinΔ && (this.group.rotation.y += spinΔ);
        position && Object.assign(this.group.position, position);
    }
    compute (position = this.group.position.clone()) {;
        let metals = [];
        this.group.position.x = this.group.position.z = 0; // relocate for computation
        this.group.updateMatrixWorld(true);
        this.group.traverse(child => 
            [child.name, child.material?.name].some(n => /^BXH14|metal/i.test(n)) && child.geometry
            && metals.push(Model.Bey.compute.gravity(child))
        );
        let {area, moment2} = new O({area: 0, moment2: 0}).add(...metals);
        let {x, y, z} = new O({x: 0, y: 0, z: 0}).add(...metals.map(m => m.map(([k, v]) => [k, m.area / area * v])));
        this.deliverables.specs = [Model.get.dimension(this.group).height, y, Math.hypot(x, z), Math.sqrt(moment2 / area)];
        this.transform(position);
        return this;
    }
    static compute = {gravity (child, v = [...Array(5)].map(_ => new THREE.Vector3())) {
        let {attributes: {position}, index} = child.geometry;
        let cloned = position;
        if (child.applyBoneTransform) {
            cloned = position.clone();
            for (let i = 0; i < position.count; i++)
                cloned.setXYZ(i, ...child.applyBoneTransform(i, v[3].fromBufferAttribute(position, i)));
        }
        let center = v[4].set(0, 0, 0), totalArea = 0, moment2 = 0;
        for (let i = 0; i < index.count / 3; i++) {
            for (let j = 0; j < 3; j++)
                v[j].fromBufferAttribute(cloned, index.getX(i * 3 + j)).applyMatrix4(child.matrixWorld);
            let area = v[3].crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0])).length() / 2;
            totalArea += area;
            center.add(v[0].clone().add(v[1]).add(v[2]).multiplyScalar(area / 3));
            moment2 += area / 6 * (v[0].x * v[0].x + v[0].z * v[0].z + v[1].x * v[1].x + v[1].z * v[1].z + v[2].x * v[2].x + v[2].z * v[2].z
                + v[0].x * v[1].x + v[0].z * v[1].z + v[1].x * v[2].x + v[1].z * v[2].z + v[2].x * v[0].x + v[2].z * v[0].z); // exact ∫r²dA over triangle
        }
        center.divideScalar(totalArea);
        return new O({name: child.name, area: totalArea, moment2, ...center});
    }}
    focus () {
        this.Model.bey.focus({...this.group.position, y: Model.get.dimension(this.group).center.y});
        return this.Model.bey.focused = this;
    }
    serialize () {return new Map([...this.values()].map(({Part, code, adjust}) => [Part.path, {code, ...adjust.rotate ? {adjust} : {}}]));}
    static place = [{x: 0, z: 55/3 * Math.sqrt(3)}, {x: -27.5, z: -55/6 * Math.sqrt(3)}, {x: 27.5, z: -55/6 * Math.sqrt(3)}]
}
Model.BeyPart = class {
    #Bey; #model; #mode = 0;
    constructor(Bey, model, props) {
        this.#Bey = Bey;
        Object.assign(this, props); // Part, code, adjust
        this.adjust ??= {rotate: 0};
        model && (this.model = model); // after adjust
        this.fused = this.Part.attr?.has('fused');
    }
    get model() {return this.#model;}
    set model(model) {
        let replacing = !!this.#model;
        replacing && this.remove(false);
        this.#Bey.group.add(this.#model = model);
        this.rotate();
        replacing && this.#Bey.assemble();
    }
    rotate = θ => this.#model.rotation.y = (θ != null ? this.adjust.rotate = θ : this.adjust.rotate) / -180 * Math.PI
    async recolor (code, colors) {
        colors ? this.#Bey.Model.adjust.paint(this.model, colors) : this.model = await Model.fetch(this.Part, code);
        this.code = code;
    }
    async mode () {
        let param = Model.BeyPart.modes[this.Part.subcomp]?.find(this.Part.abbr);
        if (!param) return;
        if (param === true)
            return Model.fetch(this.Part, this.code, this.#mode += 1)
      .catch(() => Model.fetch(this.Part, this.code, this.#mode = 0)).then(model => this.model = model);
        this.#mode = !this.#mode;
        if (Array.isArray(param))
            return param.forEach(([bone, prop, axis, value]) => this.child(bone)[prop][axis] += (this.#mode ? 1 : -1) * value);
        this.stackHeight = this.#mode * param;
        return this.#Bey.assemble();
    }
    child = bone => Model.get.child(this.#model, bone)
    remove (del = true) {
        this.#Bey.group.remove(this.model);
        this.model.traverse?.(child => Model.dispose(child));
        del && this.#Bey.delete(this.Part.subcomp);
    }
}
Model.BeyAssembly = class {
    #Bey; #current; #stackHeight = 0;
    constructor(Bey) {this.#Bey = Bey;}
    place (comp) {
        let {model} = this.#Bey.get(this.#current = comp) ?? {};
        if (!model) return this;
        model.position.y = 0; // move back
        model.position.y = this.#stackHeight - Model.get.dimension(model).y.min;
        model.position.y += ({main: .65, metal: .65, over: .86, chip: -1.24}[comp] ?? 0);
        return this;
    }
    stack (comp) {
        let {model, stackHeight} = this.#Bey.get(comp ??= this.#current) ?? {};
        if (!model) return this;
        this.#stackHeight = Model.get.dimension(model, comp == 'bit' ? /^Bit_parts?01$/ : null).y.max; //evaluate only until now
        this.#stackHeight > 20 && (comp = 'ratchet');
        this.#stackHeight += (stackHeight ?? 0) + ({bit: -1.7, ratchet: -4.1}[comp] ?? 0);
        return this;
    }
}
Model.BeyPart.modes = {
    bit: new O([
        [['Tr','Op'], true],
        [/^T[A-Z]/, -2],
    ]),
    assist: new O([
        [['D','T'], [[/AssistBlade_Mode_Bone/, 'rotation', 'z', Math.PI]]]
    ]),
    main: new O({
        Ec: [[/Blade_Mode_Bone/, 'rotation', 'z', Math.PI], [/Blade_Mode_Bone/, 'position', 'y', -.2]]
    }),
    blade: new O({
        ScSp: [[/Gimmickblade_Bone/, 'rotation', 'y', Math.PI]], 
        HlNt: [[/Base_Switch_Bone/, 'position', 'y', -5.5]],
        VnLc: true
    })
}
export default Model;
