import DB from './include/DB.js'
import { Bey, Preview } from './parts/bey.js'
import { Part } from './parts/part.js'
import { Markup } from './include/utilities.js'
import Fuse from 'https://cdn.jsdelivr.net/npm/fuse.js@7.1.0/dist/fuse.min.mjs'
Q('search ul')?.append(...LINES.flatMap(([l]) => E('li>img', {src: `img/lines.svg#${l}`})));

let CACHE;
class Cache {
    constructor() {
        let meta = DB.get('meta', 'search');
        return DB.get.essentials({drop: false, flat: true})
        .then(Parts => Promise.all([meta, ...Parts.map(P => P.revise('tile'))]))
        .then(([links, ...Parts]) => window.cache = CACHE = {
            links: [
                ...links,
                ...LINES.flatMap(([line, {divided}]) => 
                    Cache.link(['blade', ...divided ? [line] : ['', line]], line)
                ),
                Cache.link(['ratchet'], '核輪⬧固鎖輪盤'), Cache.link(['bit'], '軸心')
            ],
            parts: Parts.map(P => P.push({all: [...new Set([...P].flat(9)), Part.types.chi[[...P.attr][0]]].filter(Boolean)}))
        });
    }
    static link = ([comp, line, group], text) => ({text,
        keywords: ['零件','部件','組件','圖鑑', comp, text],
        href: `/x/parts/?${comp}${line ? `=${line}` : ''}${group ? `#${group}` : ''}`
    })
}
class Input {
    constructor() {
        this.value = Search.query = Markup.downgrade(Input.field.value.trim(), 'nobreak');
        this.targets = {};
        this.match();
        this.extend();
    }
    match (targets = this.targets) {
        let matching = (item, text) => {
            let match = Input.regexp[item].exec(text)?.[0];
            match && (targets[item] ??= new Set()).add(match);
        }
        this.value.split(/[ ,]/).forEach(text => {
            if (!text) return;
            text = text.toUpperCase();
            (targets.free ??= new Set()).add(text);
            [...Input.regexp.keys()].forEach(item => matching(item, text));
            text.replace(new RegExp([...Input.regexp.values()].map(r => r.source).join('|'), 'g'), '')
                .split(/([一-龢]+)/).forEach(t => t && t != '⬧' && targets.free.add(t));
        });
    }
    extend (targets = this.targets) {
        targets.ratchet &&= new Set(
            [...targets.ratchet].map(r => r.replace(/(?<!-)(?=\d{2}$)/, '-'))
        );
        targets.free &&= new Set([...targets.blade ?? [], ...targets.free,
            [...targets.free].map(n => /^[一-龥]{4,}/.test(n) ? [
                /^([一-龥]{2})([一-龥]+)/.exec(n).slice(1, 3), 
                /^([一-龥]+)([一-龥]{2})/.exec(n).slice(1, 3)
            ] : n)
        ].flat(9));
        let comp = ['over', 'assist', 'bit'];
        targets.complex ?
            targets.complex.forEach(t =>
                /^(.)?(.)(..)$/.exec(t).slice(1).forEach((a, i) => (targets[comp[i]] ??= new Set()).add(a))
            ) :
            targets.subblade?.forEach(b => b.length > 1 ?
                [...b].forEach((a, i) => (targets[comp[i]] ??= new Set()).add(a)) :
                (targets.assist ??= new Set()).add(b)
            );
    }
    static field = Q('[type=search]')
    static regexp = new O({
        ratchet: /\w-?\d[05](?!\d)/,
        complex: /[A-Za-z]{3,4}$/,
        bit: /[A-Za-z]{1,2}$/,
        subblade: /(?<![A-Za-z])[A-Za-z]{1,2}(?!-|\d$)/,
        blade: /[一-龥]+(?:V2)?/
    })
    static events () {
        Input.field.onfocus = async () => CACHE ??= await new Cache();
        Input.field.oninput = () => {
            !/^.XG?/i.test(Input.field.value) && (Input.field.inputMode = 'text');
            Input.field.value.trim() && new Search();
        }
    }
}
Input.events();
class Search {
    constructor(query) {
        return Promise.try(() => CACHE || new Cache()).then(cache => {
            CACHE ??= cache;
            query && (Input.field.value = decodeURI(query));
            this.preferred = Q('search ul')?.classList[0];
            this.targets = new Input().targets;
            Q('#search .preview').replaceChildren(...this.find('products'), ...this.find('parts'));
            this.targets = [...this.targets.free].join('');
            let B = Bey.build.from(Result.parts);
            Q('#search .links')?.replaceChildren(B?.names.chi ? new Result('weight', B) : '', ...this.find('links'));
        });
    }
    static precisely = targets => CACHE.parts.filter(P => P.only.name() ? 
        Search.match.name(P.names, targets.blade ?? targets.free) : 
        Search.match.abbr(P.path.at(-1), targets[P.subcomp])
    )
    static generally = ({free}, amount) => 
        new Fuse(CACHE.parts, {keys: ['abbr', 'all'], threshold: .35})
        .search({$or: [...free].map(text => ({
            $or: [{abbr: text}, {$and: text.split(/(?=\W)/).map(t => ({all: t}))}]
        }) )}) 
        .slice(0, amount).map(r => r.item)
    static match = {
        abbr: (abbr, set) => set?.has(abbr.toUpperCase()),
        name: (names, set) => names?.chi?.split(' ').some(n => set?.has(Markup.clear(n)))
    }
    find = what => Search.find[what](this.targets, this.preferred)
    static find = {
        parts (query, preferred) {
            let score = P => !P.only.name() || P.comp == 'blade' && (P.line || (/^.X$/.test(P.group) ? P.group : 'BX')) == preferred;
            let precise = Search.precisely(query);
            let general = Search.generally(query, precise.length ? 5 : 50);
            general.forEach(P => P.precise = false); 
            precise.forEach(P => P.precise = true);
            Result.parts = [...new Set([...precise, ...general])].sort((P1, P2) => score(P2) - score(P1));
            return Result.parts.map(P => new Result('part', P));
        },
        links: query => new Fuse(CACHE.links, {keys: ['keywords', 'text'], threshold: .4})
            .search(query).slice(0, 5).map(({item}) => new Result('link', item))
        ,
        products: ({free}) => [...free].map(t => /^[a-z]xg?-?\d{2,3}$/i.test(t) ?
            new Result('code', {code: t.toUpperCase().replace(/(?<![\d-])(?=\d+)/, '-')}) : ''
        )
    }
    static history = {
        show: items => Q('#search .history').replaceChildren(...items.map(item => E('button', item))),
        add: item => {
            let history = [...new Set([item, ...Storage('history') || []])].slice(0, 10);
            Search.history.show(history);
            Storage('history', history);
            gtag('event', 'SEARCH', {INPUT: item.toLowerCase()});
        }
    }
    static events () {
        Search.history.show(Storage('history') || []);
        Q('#search').onclick = ev => {
            if (ev.target.matches('ul img')) {
                Input.field.value = new URL(ev.target.src).hash.substring(1);
                Input.field.inputMode = 'numeric';
                return Input.field.focus();
            }
            ev.target.matches('ol.history *') && new Search(ev.target.innerText);
            ev.target.matches('ol:not(.history) *') && Search.history.add(Search.query);
            ev.target.matches('ol.preview button') && (ev.target.dataset.path ?
                new Preview(['cell', 'tile'], {path: ev.target.dataset.path.split(',')}, ev) : 
                new Preview(['cell', 'image'], {code: ev.target.innerText}, ev)
            );
            ev.target.matches('ol.links button') && ev.target.parentElement.Bey.preview(ev);
        }
        document.onclick = ev => {
            let a = ev.target.closest('a[href^="?"]');
            if (!a) return;
            ev.preventDefault();
            window.history.pushState({}, '', a.href);
            new Search(location.search.substring(1));
            window.scrollTo({top: 0, behavior: 'smooth'});
        };
    }
}
location.pathname == '/x/' && Search.events();
class Result {
    constructor(type, item) {return this[type](item);}
    code = ({code}) => E('li>button', code)
    part = ({path, line, group, abbr, names}) => 
        E(`li>button.icon-${path[0]}.${line || group}`, {dataset: {path}}, Markup.cell(names?.chi || abbr))
    link = ({text, href}) =>
        E('li>a', text, {
            classList: /(?<=parts\/\?).+?(?=[=#])/.exec(href)?.[0] || '',
            href, target: href.startsWith('//') ? '_blank' : ''
        })
    weight = B => {
        let button = E('li>button', [`\uE036 重量估算【`, ...B.names.chi, ...B.names.rest, `】`, E('b', B.weight)]);
        return Object.assign(button, {Bey: B});
    }
}

import { Shohin } from './include/utilities.js'
import Model from './models/model.js';
if (location.pathname == '/x/') {
    sessionStorage.news && (Q('#news').innerHTML = sessionStorage.news);
    const plugins = {
        announce: news => Q('#news').replaceChildren(
            E('h3', '最新產品'),
            ...new O(news).flatMap(([date, beys]) => [E('time', {title: date}), ...beys.map(bey => new Shohin(bey))])
        )
    };
    Q('header').after(DB(plugins).then(async () => {
        sessionStorage.news = Q('#news').innerHTML;
        CACHE ??= await new Cache();
        Shohin.after();
        location.search && new Search(location.search.substring(1));

        let products = (await DB.get('product', 'beys')).slice(0, 20)
            .filter(([code, , bey]) => !bey.includes('/') && Model.COLORS.bit[code.replace('-', '')]).slice(0, 10);
        let [code, , bey] = products[Math.floor(Math.random() * products.length)], model;
        bey = [...new Bey(bey)].map(P => [P, {code}]);
        Q('#canvas').append((model = new Model([bey])).canvas);

        let last = {y: window.scrollY, t: performance.now(), v: 0};
        window.addEventListener("scroll", () => {
            let now = performance.now();
            let impulse = (window.scrollY - last.y) / (now - last.t);
            last = {
                y: window.scrollY, t: now,
                v: Math.max(Math.abs(last.v), Math.abs(impulse)) * Math.sign(impulse || last.v)
            };
            model.animate.decay('spinΔ').from(last.v / -50).to(0).over(5);
        }, {passive: true});

        let seeing = new IntersectionObserver(ens => ens.forEach(en => en.target.classList.toggle('seeing', en.isIntersecting)));
        Q('header,section,time,.scroller', node => seeing.observe(node));
        let ul = Q('search ul'), scrolling = new IntersectionObserver(ens => {
            let major = ens.reduce((prev, en) => en.intersectionRatio > prev.intersectionRatio ? en : prev);
            ul.classList = new URL(major.target.src).hash.substring(1);
            Input.field.oninput();
        }, {root: ul, threshold: [1]});
        ul.Q('img', img => scrolling.observe(img));
    }));

    (() => {
        [['cache', 30], ['parts', 60], ['models', 90]].forEach(([item, days]) =>
            Storage('no-update')?.[item] ? 
                Date.now() > Storage('no-update')[item] && Storage.deleteCache(item) :
                Storage('no-update', {[item]: Date.now() + days*24*60*60*1000})
        );
        
        const reset = () => Promise.all([
            DB.discard(ev => Q('#reboot p').innerText = ev.type == 'blocked' ? '請先關閉所有本網的分頁' : ev.type),
            caches.delete('X'), caches.delete('X/parts'), caches.delete('X/models'),
            localStorage.clear(), sessionStorage.clear(),
            navigator.serviceWorker.getRegistrations().then(([reg]) => reg.unregister())
        ]).then(() => {
            gtag('event', 'RESET');
            onbeforeunload = () => scrollTo(0, 0);
            location.reload();
        }).catch(er => {
            Q('#reboot p').innerText = er;
            console.error(er);
        });
        const PI = 'https://aeoq.github.io/pointer-interaction.mjs';
        const distance = Q('#reboot div').clientWidth - Q('#reboot i').clientWidth;
        import(PI).then(({default: PI}) => PI.events({
            '.scroller,#search ol': {scroll: {x: true}},
            '#reboot i': {
                drop: {onto: 'span'},
                drag: {x: {min: distance*-1, max: distance}, y: false},
                lift: PI => PI.onto?.id == 'all' && reset(),
            }
        })).catch(() => caches.open('X').then(cache => cache.delete(PI)));
    })();
}
export default Search;