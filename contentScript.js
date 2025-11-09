const DEBUG = false
const COURSE_ELEMENTS_SELECTOR = '.mycourses.row-fluid'
const COURSE_LINKS_SELECTOR = 'section[data-block="my_courses_list"] ul.unlist li div.column a'
const COURSE_HEADER_SELECTOR = 'instance-388709-header'

const WAITING_FOR_GRADE_COLOR = "#ff6200"

const TARGET_URL_TO_PARSE = 'https://edu.rosdistant.ru/my/study/'

const STORAGE_KEY = 'fx_annotations'
const COLORS = {
    FAIL: "#a8324a",
    PASS_SATISFACTORY: "#cf7119",
    PASS_GOOD: "#84dba7",
    PASS_EXCELLENT: "#16e068",
}
const STYLE_SET = [
    { name: 'Сдано', props: { textDecoration: 'line-through', fontWeight: '800' } },
    { name: 'Ждёт оценки', props: { color: WAITING_FOR_GRADE_COLOR } },
];


console.log("[Content Script] Loaded on https://edu.rosdistant.ru/my/. Starting same-origin data fetch from /my/study/...");

function parseCourseData(htmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, 'text/html');

    const courseElements = doc.querySelectorAll(COURSE_ELEMENTS_SELECTOR);
    const structuredData = [];

    courseElements.forEach(courseElement => {
        const nameElement = courseElement.querySelector('.coursename a');
        const subjectName = nameElement ? nameElement.textContent.trim() : null;

        const scoreRankElements = courseElement.querySelectorAll('.rank.span2');
        let score = 0;

        if (scoreRankElements.length >= 2) {
            const scoreElement = scoreRankElements[scoreRankElements.length - 1];
            if (scoreElement) {
                let scoreText = scoreElement.textContent;
                const scoreMatch = scoreText.match(/(\d+)/g);
                score = scoreMatch ? parseInt(scoreMatch[scoreMatch.length - 1], 10) : 0;
            }
        }

        if (subjectName) {
            structuredData.push({
                subject: subjectName,
                score: score
            });
        }
    });

    return structuredData;
}


function updateMyCoursesList(courses) {
    const courseMap = new Map();
    courses.forEach(course => {
        courseMap.set(course.subject.trim(), course.score);
    });

    console.log('[Content Script] Course Data Map for Lookup:', courseMap);

    const courseLinks = document.querySelectorAll(COURSE_LINKS_SELECTOR);

    if (courseLinks.length === 0) {
        console.warn('[Content Script] Could not find course links on /my/ page. Check selector for block_my_courses_list.');
        return;
    }

    let updatedCount = 0;

    courseLinks.forEach(link => {
        const courseTitle = link.getAttribute('title')?.trim();

        if (courseTitle && courseMap.has(courseTitle)) {
            const score = courseMap.get(courseTitle);

            if (link.querySelector('.extension-score')) {
                return;
            }

            const scoreSpan = document.createElement('span');
            scoreSpan.classList.add('extension-score');
            scoreSpan.textContent = ` (${score})`;
            scoreSpan.style.marginLeft = '5px';
            scoreSpan.style.fontWeight = '800';
            scoreSpan.style.whiteSpace = 'nowrap';

            var color
            if (score >= 85 && score <= 100) {
                color = COLORS.PASS_EXCELLENT;
            } else if (score >= 70 && score <= 84) {
                color = COLORS.PASS_GOOD;
            } else if (score >= 55 && score <= 69) {
                color = COLORS.PASS_SATISFACTORY;
            } else {
                color = COLORS.FAIL;
            }
            scoreSpan.style.color = color


            link.appendChild(scoreSpan);

            updatedCount++;
        }
    });

    const header = document.getElementById(COURSE_HEADER_SELECTOR);
    if (header) {
        header.textContent = `Мои курсы (Обновлено: ${updatedCount} из ${courseLinks.length})`;
    }

    console.log(`[Content Script] Updated ${updatedCount} course links with scores.`);
}


async function fetchAndApplyCourseData() {
    try {
        const response = await fetch(TARGET_URL_TO_PARSE);

        if (!response.ok) {
            console.error(`[Content Script] Same-origin fetch failed. Status: ${response.status}. This often means you were redirected to a login page.`);
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const htmlText = await response.text();
        const courses = parseCourseData(htmlText);

        console.log('[Content Script] Parsed Course Data:', courses);

        updateMyCoursesList(courses);

    } catch (error) {
        console.error("[Content Script] Failed to fetch, parse, or apply data:", error);
        const coursesBlock = document.querySelector('section[data-block="my_courses_list"]');
        if (coursesBlock) {
            const errorDiv = document.createElement('div');
            errorDiv.textContent = `[Расширение] Ошибка загрузки данных. Проверьте консоль.`;
            errorDiv.style.cssText = 'color: #ef4444; background: #fee2e2; padding: 10px; border-radius: 4px; margin-top: 10px;';
            coursesBlock.appendChild(errorDiv);
        }
    }
}


function toArrayLike(coll) {
    if (!coll) return [];
    try { return Array.from(coll); } catch (e) { return Array.prototype.slice.call(coll); }
}

function cssPropName(jsName) {
    return jsName.replace(/[A-Z]/g, m => '-' + m.toLowerCase());
}

function generateSelector(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.id) {
        try { return `#${CSS.escape(el.id)}`; } catch (e) { return `#${el.id}`; }
    }

    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node.tagName.toLowerCase() !== 'html') {
        const tag = node.tagName.toLowerCase();
        let selector = tag;

        const clsList = toArrayLike(node.classList);
        if (clsList.length) {
            const cls = clsList.slice(0, 2).map(c => {
                try { return `.${CSS.escape(c)}`; } catch (e) { return `.${c}`; }
            }).join('');
            selector += cls;
        }

        const parent = node.parentNode;
        if (parent && parent.children) {
            const siblings = toArrayLike(parent.children).filter(ch => {
                try { return ch.tagName === node.tagName; } catch { return false; }
            });
            if (siblings.length > 1) {
                const allChildren = toArrayLike(parent.children);
                let index = -1;
                for (let i = 0; i < allChildren.length; i++) {
                    if (allChildren[i] === node) { index = i + 1; break; }
                }
                if (index > 0) selector += `:nth-child(${index})`;
            }
        }

        parts.unshift(selector);
        node = node.parentNode;
        if (parts.length > 8) break;
    }

    return parts.join(' > ');
}

function applyStyleToElement(el, styleIndex) {
    if (!el || el.nodeType !== 1) return;
    STYLE_SET.forEach(s => {
        Object.keys(s.props).forEach(p => {
            try { el.style.removeProperty(cssPropName(p)); } catch (e) { }
        });
    });

    if (styleIndex == null) return;

    const style = STYLE_SET[styleIndex];
    if (!style) return;
    for (const [k, v] of Object.entries(style.props)) {
        try { el.style.setProperty(cssPropName(k), v, 'important'); } catch (e) { }
    }
}

async function loadRules() {
    try {
        const data = await browser.storage.local.get(STORAGE_KEY);
        return data[STORAGE_KEY] || {};
    } catch (e) { return {}; }
}

async function saveRules(rules) {
    const obj = {}; obj[STORAGE_KEY] = rules;
    try { await browser.storage.local.set(obj); } catch (e) { }
}

async function reapplyAll() {
    const rules = await loadRules();
    for (const [selector, idx] of Object.entries(rules)) {
        if (!selector) continue;
        try {
            const el = document.querySelector(selector);
            if (el) applyStyleToElement(el, idx);
        } catch (e) { }
    }
}

async function setStyleOnElement(el, styleIndex) {
    if (!el || el.nodeType !== 1) return;
    const selector = generateSelector(el);
    if (!selector) return;
    const rules = await loadRules();

    if (styleIndex == null) {
        delete rules[selector];
        applyStyleToElement(el, null);
    } else {
        rules[selector] = styleIndex;
        applyStyleToElement(el, styleIndex);
    }

    await saveRules(rules);
}

function showStyleMenu(ev) {
    const path = (ev.composedPath && ev.composedPath()) || [];
    const target = path.find(n => n && n.nodeType === 1) || ev.target;

    const tag = target && target.tagName && target.tagName.toLowerCase();
    if (!target || tag === 'input' || tag === 'textarea' || target.isContentEditable) return;

    document.querySelectorAll('.fx-style-popup').forEach(e => e.remove());

    const menu = document.createElement('div');
    menu.className = 'fx-style-popup';
    Object.assign(menu.style, {
        position: 'fixed',
        left: `${ev.clientX}px`,
        top: `${ev.clientY}px`,
        zIndex: 2147483647,
        background: '#fff',
        border: '1px solid #aaa',
        borderRadius: '6px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.16)',
        fontSize: '13px',
        padding: '4px 0',
        minWidth: '140px',
        userSelect: 'none',
    });

    const makeItem = (label, onClick) => {
        const it = document.createElement('div');
        it.textContent = label;
        Object.assign(it.style, {
            padding: '6px 12px',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
        });
        it.addEventListener('mouseenter', () => it.style.background = '#eee');
        it.addEventListener('mouseleave', () => it.style.background = '');
        it.addEventListener('click', async (e) => {
            e.stopPropagation();
            try { await onClick(); } catch (err) { }
            menu.remove();
        });
        return it;
    };

    STYLE_SET.forEach((s, i) => menu.appendChild(makeItem(s.name, () => setStyleOnElement(target, i))));
    menu.appendChild(makeItem('Очистить стили элемента', () => setStyleOnElement(target, null)));
    menu.appendChild(makeItem('Очистить стили на странице', async () => {
        const rules = await loadRules();
        const selectors = Object.keys(rules);
        for (const selector of selectors) {
            try {
                const el = document.querySelector(selector);
                if (el) {
                    applyStyleToElement(el, null);
                }
            } catch (e) {
                console.log(e);
            }
        }

        await saveRules({});
        reapplyAll();
    }));
    document.body.appendChild(menu);

    const removeMenu = () => menu.remove();
    const onOutside = (e) => { if (!menu.contains(e.target)) removeMenu(); };
    const onKey = (e) => { if (e.key === 'Escape') removeMenu(); };

    setTimeout(() => {
        document.addEventListener('click', onOutside, { once: true, capture: true });
        window.addEventListener('blur', removeMenu, { once: true });
        window.addEventListener('resize', removeMenu, { once: true });
        window.addEventListener('scroll', removeMenu, { once: true });
        document.addEventListener('keydown', onKey, { once: true });
    }, 0);
}

document.addEventListener('contextmenu', (ev) => {
    if (ev.ctrlKey || ev.metaKey) {
        ev.preventDefault();
        showStyleMenu(ev);
        ev.stopPropagation();
    }
}, true);

let __fx_reapply_timeout = null;
const observer = new MutationObserver(() => {
    if (__fx_reapply_timeout) return;
    __fx_reapply_timeout = setTimeout(() => {
        __fx_reapply_timeout = null;
        reapplyAll().catch(() => { });
    }, 250);
});
observer.observe(document.documentElement || document.body, { childList: true, subtree: true });

reapplyAll().catch(() => { });
fetchAndApplyCourseData();

if (DEBUG) {
    const indicator = document.createElement('div');
    indicator.textContent = 'Расширение Активно (Scores Injector)';
    indicator.style.cssText = 'position: fixed; top: 10px; right: 10px; background: #10b981; color: white; padding: 5px 8px; border-radius: 4px; z-index: 10000; font-size: 12px; font-family: sans-serif; box-shadow: 0 2px 4px rgba(0,0,0,0.2);';
    document.body.appendChild(indicator);
}

browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log("[Content Script] Received message:", request.action);

    if (request.action === "refreshScores") {
        fetchAndApplyCourseData()
            .then(() => sendResponse({ status: "success", message: "Scores refreshed." }))
            .catch(error => sendResponse({ status: "error", message: error.message }));
        return true;
    } else if (request.action === "reapplyStyles") {
        reapplyAll()
            .then(() => sendResponse({ status: "success", message: "Styles re-applied." }))
            .catch(error => sendResponse({ status: "error", message: error.message }));
        return true;
    }
});
