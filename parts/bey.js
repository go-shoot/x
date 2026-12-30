import DB from '../include/DB.js';
import { Part, Cell } from './part.js';
import { Glossary, Markup, Transition, Keihin } from '../include/utilities.js';
import Maps from '../products/maps.js';
import Model from '../models/model.js';

let PARTS, Blade, Ratchet, Bit;
class Bey {
    constructor(bey, {select} = {}) {
        if (typeof bey == 'string') {
            this.abbr.to.parts(bey).to.names(['hk', 'tw', 'jap']);
        } else if (Array.isArray(bey)) {
            let [code, type, abbr, ...rest] = bey;
            this.abbr.to.parts(this.abbr = abbr);
            this.Row = new Row(this, code, type, rest, select);
        } else {
            Object.assign(this, bey);
            this.parts.to.names(['hk', 'tw'], true);
        }
    }
    *[Symbol.iterator]() {
        let Ps = [...[this.blade].flat(), this.ratchet, this.bit].filter(P => P?.abbr);
        for (const P of Ps) yield P;
    }
    abbr = {to: {parts: abbr => {
        abbr = new O(abbr.split(' ').map((a, i) => [Bey.comps[i], a]));
        ['ratchet', 'bit'].forEach(comp => this[comp] = 
            PARTS[comp][abbr[comp]] ?? new Part[comp](abbr[comp] == '=' ? {fused: true} : {})
        );
        let line = Blade.sub.find(([, {delim}]) => (abbr.blade = abbr.blade.split(delim)).length > 1)?.[0];
        if (abbr.blade.length > 1) {
            let subs = Blade.sub[line][abbr.blade.length];
            this.blade = abbr.blade.map((b, i) => PARTS.blade[line][subs[i]][b] ?? new Blade({group: subs[i]}));
            this.blade.forEach(P => P.abbr && (this[P.subcomp] = P));
        } else
            this.blade = PARTS.blade[abbr.blade[0]] ?? new Blade;
        this.line = line || (/^.X/.test(this.blade.group) ? this.blade.group : this.blade.abbr ? 'BX' : '');
        return this.parts;
    }}}
    parts = {to: {names: (locales, index = false) => {
        let {true: named = [], false: abbrd = []} = Object.groupBy([this.blade].flat(), P => P.only.name());
        let rest = (abbrd?.map(b => b.abbr) ?? []).join('') + Markup.upgrade(this.ratchet?.abbr, 'nobreak') + (this.bit?.abbr ?? '');
        this.names = {rest};
        [locales].flat().forEach(l =>
            this.names[l] = (l == 'hasbro' ? named.reverse() : named).map(b => b.keyword(l))
                .join(['hasbro', 'eng'].includes(l) ? ' ' : '')
        );
        if (this.names.hk && this.names.tw) {
            this.names.chi = [...new Set([this.names.hk, this.names.tw])].join(' ');
            this.names.chi = this.names.chi ?
                [...Markup.cell(this.names.chi)] : index ? blade.map(b => b.abbr).join('.') : '';
        }
        return this.names;
    }}}
    get weight () {
        let adjust = {'+': .3, '=': 0, '-': -.3};
        let sum = [this.blade, this.ratchet, this.bit].flat().reduce((sum, P) => 
            sum += P?.stat ? parseInt(P.stat[0]) + adjust[P.stat[0].at(-1)] : 0
        , 0);
        return Math.round(sum) + (sum % 1 >= .849 ? '≈' : sum % 1 >= .499 ? '−' : sum % 1 > .149 ? '+' : '≈');
    }
    preview = ev => new Preview('tile', Bey.comps.flatMap(c => this[c]).map(P => ({path: P.path})), ev);
    static comps = ['blade', 'ratchet', 'bit']
    static build = {from: Parts => {
        if (Parts.length > 10) return;
        let bey = [];
        let exist = (P, comp, line) => comp == P.subcomp && (line ? line == P.path[1] : true) && P.stat?.[0]; //only weighted
        let matched = [...Blade.sub].flatMap(([line, obj]) => [...obj.values()].map(subs => 
            Array.isArray(subs) && subs.map(sb => Parts.find(Part => exist(Part, sb, line)))
        )).filter(Boolean);
        bey[0] = matched.find(Parts => Parts.every(P => P?.precise)) ?? matched.find(Parts => Parts.every(Boolean)) ??
                 Parts.find(P => P.precise && exist(P, 'blade')) ?? Parts.find(P => exist(P, 'blade'));
        if (!bey[0]) return;
        [bey[1], bey[2]] = ['ratchet', 'bit'].map(comp => Parts.find(P => P.precise && exist(P, comp)) ?? Parts.find(P => exist(P, comp)));
        let valid = !Bey.invalidity.some(rules => rules.every((r, i) =>
            r == null || !bey[i] || !bey[i].attr || Array.isArray(bey[i]) ? false : 
            r === true ? bey[i] : 
            r.startsWith('!') ? !bey[i].attr.has(r.substring(1)) : bey[i].attr.has(r))
        );
        return valid ?
            new Bey({blade: bey[0], ratchet: bey[1] ?? new Ratchet, bit: bey[2] ?? new Bit}) :
        bey[0].length ?
            new Bey({blade: bey[0], ratchet: new Ratchet, bit: new Bit}) : '';
    }}
    static invalidity = [
        ['simple', '!simple'],
        ['fused', true],
        [, true, 'fused']
    ]
}
Bey.import = PARTS_ => ([PARTS, {Blade, Ratchet, Bit}] = [PARTS_, Part]) && Object.assign(window, {PARTS: PARTS_});

class Row {
    static observer = new IntersectionObserver(entries => {
        entries.forEach(en => en.isIntersecting ? 
            en.target.firstChild || en.target.Row.intersect.callback() : 
            en.target.closest('dialog') || en.target.replaceChildren()
        );
        window.onresize();
    }, {rootMargin: '100px 0px'});
    constructor(Bey, code, classes, rest, select) {
        let [video, more] = ['string', 'object'].map(t => rest.find(o => typeof o == t));
        let tr = this.tr = E('tr', {
            id: code, title: Bey.abbr,
            classList: [Bey.line, classes], dataset: video ? {video} : {},
        });
        Row.observer.observe(this.tr);
        this.tr.Row = this;
        this.tr.Bey = this.Bey = Bey;
        this.more(more);
        this.intersect = Object.assign([() => this.fill()], {callback: function() {return this.forEach(f => f(tr))}});
        select && this.select(select);
        return this.tr;
    }
    fill (Bey = this.Bey) {
        this.tr.replaceChildren(this.code(), 
            ...[[Bey.blade].flat().map(b => b.cell()), Bey.ratchet.cell(), Bey.bit.cell()].flat(9)
        );
        Cell.fill(document.forms[0]?.lang.value || 'chi', this.tr);
    }
    code ({id: code, classList: classes} = this.tr) {
        code = code.split('_');
        return E('td', [
            code[0].replace(/(?<=-)\?\d/, '  ').padStart(6, ' '), 
            code[1] && classes.contains('RB') ? E('sub', code[1]) : ''
        ]);
    }
    more ({coat, mode, get} = {}) {
        coat && E(this.tr).set({'--coat': coat});
        mode && (this.tr.dataset.mode = JSON.stringify(mode));
        get && (this.tr.dataset.get = typeof get == 'number' ? `×${get}` : get);
    }
    select (comp) {
        let f = td => {
            td ??= this.tr.Q(`td[headers='${comp}']`);
            td?.classList.add('model');
            td?.scrollIntoView();
            setTimeout(() => td?.classList.remove('model'), 3000);
        }
        let td = this.tr.Q(`td[headers='${comp}']`);
        td ? f(td) : this.intersect.push(() => f());
    }
}

class Search {
    #byAbbr;
    constructor(query) {
        return Promise.all(DB.transform(PARTS).to.array().map(P => P.revise('cell'))).then(() => {
            this.regexp = [];
            if (typeof query == 'string') {
                this.#byAbbr = query.toUpperCase() != 'V2' && /^[^一-龥]{1,2}$/.test(query);
                query = query.replace(/[’'ʼ´ˊ]/g, '′');
                /^\/.+\/\w?$/.test(query) ?
                    this.regexp.push(new RegExp(.../^\/(.+)\/(\w?)$/.exec(query).slice(1))) :
                !/^.X/i.test(query) ?
                    this.lookup(RegExp.escape(query)) : '';
            } else {
                this.query = query.toReversed().slice(1).reduce((obj, key) => new O({[key]: obj}), query.at(-1));
                this.href = Part.href(query, query.length == 4 ? '?..=' : '?=');
            }
            this.build();
            return Search.beys;
        }).then(beys => ({
            beys: [beys].flat().filter(bey =>
                this.regexp.some(r => r.test(bey.title ?? bey[2])) ||
                typeof query == 'string' && query.length >= 2 && 
                    this.#search.code(query.split(' '), bey.id ?? bey[0])
            ),
            href: this.href || `?search=${query}`
        }));
    }
    lookup (string) {
        this.query = this.#search.deep(string.split(' ')).map(([comp, Parts]) => [comp, new A(
            [...Parts.filter(([, P]) => P instanceof Part).keys()], 
            {...Parts.filter(([, P]) => !(P instanceof Part)).map(([line, subs]) => 
                [line, subs.map(([s, Parts]) => [s, [...Parts.keys()]]).filter(([, abbrs]) => abbrs.length)]
            )}
        )]);
    }
    #search = {
        deep: (target, Parts = PARTS) => Parts.map(([comp, Parts]) => [comp, Parts.filter(([, P], i, arr) => 
            P instanceof Part ? this.#search.match(target, P) : arr[i][1] = this.#search.deep(target, P)
        )]),
        match: (target, {abbr, names = {}}) => Array.isArray(target) ?
            target.some(t => this.#search.match(t, {abbr, names})) :
            new RegExp(`^${target}$`, 'i').test(abbr) ||
            !this.#byAbbr && Object.values(names).some(n => new RegExp(target, 'i').test(Markup.clear(n))),
        code: (target, code) => Array.isArray(target) ?
            target.some(t => this.#search.code(t, code)) : 
            new RegExp(RegExp.escape(target.replace('-', '')), 'i').test(code.replace(/[- ]/g, ''))
    }
    build () {
        const q = this.query;
        if (!q) return;
        if (q.blade) {
            let single = q.blade instanceof A ? [...q.blade] : typeof q.blade == 'string' ? q.blade : null;
            let divided = q.blade instanceof A ? {...q.blade} : typeof q.blade == 'object' ? q.blade : null;
            single?.length && this.regexp.push(new RegExp(`^${Search.#or(single)} `, 'u'));
            divided && Blade.sub.each(([line, {delim}]) => 
                new O(Blade.sub[line]).each(([_, subs]) => Array.isArray(subs) && 
                    Object.keys(divided[line]).forEach(sub => subs.includes(sub) && 
                        this.regexp.push(new RegExp(`^${subs.map(sub => Search.#or(divided[line][sub])).join(`\\${delim}`)} `, 'u'))
                    )
                )
            );
        }
        if (q.ratchet?.length || q.ratchet?.size)
            this.regexp.push(new RegExp(` ${Search.#or(q.ratchet instanceof A ? [...q.ratchet] : q.ratchet)} `));
        if (q.bit?.length || q.bit?.size)
            this.regexp.push(new RegExp(` ${Search.#or(q.bit instanceof A ? [...q.bit] : q.bit)}$`, 'u'));
    }
    static get beys () {return Promise.try(() => Q('tbody tr') ?? DB.get('product', 'beys'));}
    static #or = abbrs => abbrs?.length ? `(?:${[abbrs].flat().filter(a => typeof a == 'string').join('|')})` : '[^.]+?'
}
class Preview {
    constructor(kind, query, ev) {
        ev && Transition.popover('show', ev, Preview.dialog);
        if (Array.isArray(query)) 
            return query.forEach(q => new Preview(kind, q));
        let {type, code, bey, path} = query;
        if (kind == 'news')
            return [
                ...this.#image.src('main', code),
                ...this.#image.src('more', code, '', this.#image.params(code, type).amount),
            ];
        return [kind].flat().reduce((pr, w) => pr.then(() => this[w]({code, bey, path}, ev)), Promise.resolve())
        .then(() => Glossary(Preview.dialog));
    }
    cell = ({code, path}) => new Search(path || code?.split('_')[0])
        .then(({beys, href}) => {
            Q('#cells').append(E('table', {onclick: Preview.for.table}, [
                Preview.#thead(href), 
                E('tbody', beys.map(bey => new Bey(bey, path && bey[0] === code ? {select: path.at(-2)} : {}).Row))
            ]));
            this.model(path);
        })
    tile = ({code, path}) => PARTS.at(path).tile?.(code ? {timeout: tile => tile.act.model(null, code)} : {})
        .then(tile => {
            Q('#tiles').append(tile); 
            Q('#tiles').children.length > 1 ? Preview.dialog.Q('canvas').remove() : this.model(path);
        })
    diamond = ({code, bey}) => DB.get('product', 'keihins')
        .then(beys => {
            if (!beys[code]) return;
            Preview.dialog.Q('#images').append(Preview.#modelLink(code));
            Preview.dialog.Q('diamond-grid').append(new Keihin({code, bey, ...beys[code]}));
        })
    model (path) {
        if (Preview.dialog.Q('canvas') || !path) return;
        let model, reorder = ev => {
            ev.stopPropagation();
            ev.target.tagName == 'INPUT' && model.list.reorder(ev.target.checked ? 'hue' : false);
        }
        Q('#models').append(
            E('label.toggle', {onclick: reorder, title: '\uE02A 排序'}, E('input', {type: 'checkbox', name: 'hue'})),
            E('figure>canvas') 
        );
        return new Search(path).then(({beys}) => {
            let param = new Map([[path, beys.map(({id, 0: code}) => id || code)]]);
            model = new Model(param, {onclick: ({innerText: code}) => {
                Q('#preview x-part')?.act.model(null, code);
                Q(`x-part[id='${path[3] ? path.slice(-2).join('.') : path.at(-1)}']`)?.act.model(null, code);
                Q(`#preview [id='${code}']`)?.Row.select(path.at(-2));
            }});
        });
    }
    image ({code}, ev) {
        let a = Preview.#modelLink(code);
        code = code.split('_')[0];
        if (/^BXA-\d+$/.test(code))
            return Preview.dialog.Q('#images').append(
                ...Maps.images.find(code).map(src => E('img', {
                    src: `//pbs.twimg.com/media/${src}?format=jpg&name=large`, loading: 'lazy'
                }))
            ); 
        let {code: c, video, lowercase, markup, amount} = this.#image.revisions(code);
        Preview.dialog.Q('#images').append(
            ev.target.tagName == 'TD' ? a : Preview.#modelLink(Q('#cells tbody tr:first-child')?.id) || '',
            ...video?.split(',').map(vid => E('a', {href: `//youtu.be/${vid}?start=60`, target: '_blank'})) ?? [],
            ...this.#image.src('main', c),
            ...this.#image.src('more', c, markup.more, amount),
            ...this.#image.src('detail', lowercase ? c.toLowerCase() : c, markup.detail),
        );
    }
    #image = {
        revisions: code => {
            let video = Q(`tr[id^='${code}'][data-video]`)?.dataset.video;
            let {lowercase, amount} = this.#image.params(code);
            let {alias, _, ...markup} = Maps.images.find(code) ?? {};
            code = (alias || code).replace('-', _ ? '_' : '');
            return {code, video, lowercase, markup, amount};
        },
        params: (code, type) => ({
            lowercase: (([line, number]) => Maps.lowercase[line]?.(number))(code.split('-')),
            amount: 9 * (/set|random/i.test(type) ? 3 : Math.min(Q(`[id^='${code}']`, []).length || 1))
        }),
        src: (type, code, markup, amount) => 
            [...markup ? Markup.image(markup, {no: code}) : [code]]
                .flatMap(code => this.#image.format[type](code, amount)).map(src => E('img', {
                    loading: 'lazy',
                    src: src.replace(/^(?!\/).+$/, `//beyblade.takaratomy.co.jp/beyblade-x/lineup/_image/$&.png`)
                }))
        ,
        format: {
            main: code => `${code}@1`,
            more: (code, amount) => [...Array(amount)].map((_, i) => `${code}_${`${i+1}`.padStart(2, 0)}@1`),
            detail: code => `detail_${code}`
        },
    }
    static #modelLink = code => !code || /(\?|BBLD|BXA)/.test(code) ? '' : E('a', {href: `/x/models/?${code}`});
    static for = {
        table (ev) {
            if (!location.pathname.includes('products')) return;
            let code = ev.target.parentElement.id;
            if (ev.target.matches('.Lm :first-child')) 
                return new Preview('diamond', {code, bey: ev.target.parentElement.title}, ev);
            if (ev.target.matches(':first-child'))
                return new Preview('image', {code}, ev);
            if (ev.target.Part)
                return new Preview('tile', {code, path: ev.target.Part.path}, ev);
        }
    }
    static dialog = Q('#preview') || Q('body').appendChild(E('dialog#preview', {
        popover: 'auto',
        onclick (ev) {
            if (Preview.dialog.Q('.PI-animate,.PI-animating,.PI-receiving,.PI-dragged')) return;
            Transition.popover('hide', ev, ev.currentTarget);
            Preview.clear();
        }
    }, [E('div#cells'), E('div#models'), E('div#tiles'), E('div#images'), E('diamond-grid')]));
    static #thead = href => E('thead>tr', [
        E('th', href ? E('a', {href: `/x/products/${href}`}) : 'CODE'), 
        E('th.icon-blade', {colSpan: 6}),
        E('th.icon-ratchet'),
        E('th.icon-bit', {colSpan: 2}),
    ]);
    static clear = () => [...Preview.dialog?.children].forEach(div => div.innerHTML = '');
}
export {Bey, Search, Preview};