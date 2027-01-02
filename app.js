// This will be replaced at build time with actual data from GitHub secrets
const USER_DATA_PLACEHOLDER = '<!-- USER_DATA_INJECT -->';

let fullUserData = [];
let processedData = {
    users: [],
    colorCounts: {},
    userColors: {}
};

// Utility: Convert decimal to hex color
function decimalToHex(decimal) {
    return '#' + parseInt(decimal).toString(16).padStart(6, '0').toUpperCase();
}

// Utility: Parse hex color (#RRGGBB) to { h, s, l } (h: 0-360, s/l: 0-100)
function hexToHsl(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l: l * 100 };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    switch (max) {
        case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
        case g: h = ((b - r) / d + 2) / 6; break;
        default: h = ((r - g) / d + 4) / 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
}

// Utility: Format username
function formatUsername(user) {
    const name = user.name || '';
    return `${name}#${user.id}`;
}

// Utility: Copy to clipboard
function copyToClipboard(text, message = 'Copied to clipboard!') {
    navigator.clipboard.writeText(text).then(() => {
        // Show temporary feedback
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.textContent = message;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 2000);
    }).catch(err => {
        console.error('Failed to copy:', err);
    });
}

// Load and process data
async function loadData() {
    try {
        const response = await fetch('userdata_pixelcons.json', { cache: 'no-cache' });
        const raw = await response.json();

        // Support both legacy array format and new {lastUpdated, members} format
        if (Array.isArray(raw)) {
            fullUserData = raw;
        } else {
            fullUserData = raw.members || [];
            if (raw.lastUpdated) {
                const el = document.getElementById('last-updated');
                if (el) {
                    const d = new Date(raw.lastUpdated);
                    el.textContent = 'Data as of '
                        + d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
                        + ' · '
                        + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                }
            }
        }

        processData();
        initializeApp();
    } catch (error) {
        console.error('Error loading data:', error);
        document.querySelector('main').innerHTML = '<div class="error">Failed to load data. Please try again later.</div>';
    }
}

// Process raw data
function processData() {
    processedData.users = fullUserData.map(user => {
        // Map short keys: i=id, n=name, l=level, c=colors
        // (Set: a few profiles list the same color twice)
        const colors = user.c ? [...new Set(user.c.split(',').map(c => c.trim()).filter(c => c))] : [];
        return {
            id: user.i,
            name: user.n,
            level: user.l,
            experience: user.e || 0,
            colors: colors
        };
    });

    // Count color occurrences
    processedData.colorCounts = {};
    processedData.users.forEach(user => {
        user.colors.forEach(color => {
            processedData.colorCounts[color] = (processedData.colorCounts[color] || 0) + 1;
        });
    });

    // Create user color map
    processedData.userColors = {};
    processedData.users.forEach(user => {
        processedData.userColors[user.id] = new Set(user.colors);
    });
}

// Initialize the application
function initializeApp() {
    setupTabSwitching();
    setupUserModal();
    setupUserDirectory();
    initTop500();
    initTopPartners();
    initRankings();
    loadEventLeaderboards();
    loadGuildLeaderboard();
}

// Tab switching with hash routing
const VALID_TABS = ['top500', 'partners', 'rankings', 'guilds', 'users', 'events'];
const DEFAULT_TAB = 'rankings';

function activateTab(tabId) {
    // The old Global page is now part of the Global Rankings page
    if (tabId === 'global') {
        tabId = 'users';
        history.replaceState(null, '', '#users');
    }
    if (!VALID_TABS.includes(tabId)) tabId = DEFAULT_TAB;
    document.querySelectorAll('.tab-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.tab === tabId);
    });
    // Open the section holding this page and close the other one
    document.querySelectorAll('.tab-group').forEach(group => {
        group.open = group.querySelector('.tab-btn.active') !== null;
    });
    document.querySelectorAll('.tab-content').forEach(c => {
        c.classList.toggle('active', c.id === tabId);
    });
    if (tabId === 'users') openUserDirectory();
}

function setupTabSwitching() {
    // Activate tab from current hash, defaulting to rankings
    const initial = (location.hash.slice(1) || DEFAULT_TAB);
    activateTab(initial);

    // Click → update hash (hashchange handler does the actual switch)
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            location.hash = btn.dataset.tab;
        });
    });

    // Back/forward and direct hash navigation
    window.addEventListener('hashchange', () => {
        activateTab(location.hash.slice(1) || DEFAULT_TAB);
    });
}

// User Modal
function setupUserModal() {
    const modal = document.getElementById('userModal');
    const closeBtn = modal.querySelector('.close');

    closeBtn.addEventListener('click', () => {
        modal.classList.remove('show');
    });

    window.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.classList.remove('show');
        }
    });

    // Add click handlers for all user names
    document.addEventListener('click', (e) => {
        const name = e.target.closest('.user-name');
        if (name) showUserModal(parseInt(name.dataset.userId));
    });
}

// The popup for any player. Tracked members come from the PIXELCONS data,
// everyone else from the user directory.
let modalRequest = 0;

async function showUserModal(userId) {
    const modal = document.getElementById('userModal');
    const modalContent = document.getElementById('modalUserInfo');
    const member = processedData.users.find(u => u.id === userId);
    const request = ++modalRequest;

    modalContent.innerHTML = '<p>Loading…</p>';
    modal.classList.add('show');
    if (!member) openUserDirectory();
    const [guilds] = await Promise.all([loadUserGuilds(), member ? null : userDirectory]);
    if (request !== modalRequest) return; // another name was clicked meanwhile

    const listed = member ? null : directoryUsers.find(u => u.id === userId);
    if (!member && !listed) {
        modalContent.innerHTML = '<p>Player data is not available right now.</p>';
        return;
    }
    const guild = guildOf(guilds, userId);
    const facts = [
        ['Level', member ? member.level : listed.level],
        ['Total XP', (member ? member.experience : listed.xp).toLocaleString()]
    ];
    if (member) facts.push(['Colors Owned', member.colors.length]);
    else if (listed.joined) facts.push(['Joined', joinedCell(listed.joined)]);
    facts.push(['Guild', !guilds ? 'Not available' : guild ? escapeHtml(guild.n) : 'None']);
    // Once PIXELCONS, always counted as PIXELCONS, whatever guild they are in now
    if (member && guilds && guild?.n !== guildOf(guilds, PIXELCONS_LEADER_ID)?.n) {
        facts.push(['PIXELCONS', '💛💙 Past member, still counted']);
    }

    modalContent.innerHTML = `<h2>${escapeHtml(member ? formatUsername(member) : `${listed.name}#${listed.id}`)}</h2>`
        + facts.map(([label, value]) => `<p><strong>${label}:</strong> ${value}</p>`).join('');
    if (guild?.t) {
        const box = document.createElement('div');
        box.className = 'guild-tag';
        box.innerHTML = '<strong>Guild Tag:</strong>';
        modalContent.append(box);
        box.append(guildTagFrame(guild.t));
    }
}

// GUILD TAGS
// user_guilds.json: {guilds: [{n: name, t: tag HTML}], users: {id: index into guilds}}
const PIXELCONS_LEADER_ID = 1607;
let userGuilds = null; // promise, so the file is fetched once

function loadUserGuilds() {
    if (!userGuilds) {
        userGuilds = fetch('user_guilds.json', { cache: 'no-cache' })
            .then(response => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            })
            .catch(error => {
                console.error('Error loading guild tags:', error);
                userGuilds = null; // try again next time
                return null;
            });
    }
    return userGuilds;
}

function guildOf(data, userId) {
    const index = data?.users[userId];
    return index === undefined ? null : data.guilds[index];
}

// A guild tag is HTML written by a guild's owner, so never put it in this page.
// It is drawn in a frame that cannot run scripts or follow links, and that loads
// nothing but embedded images and the one image host a real tag uses.
const TAG_FRAME_HEAD = '<!doctype html><meta charset="utf-8">'
    + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '
    + 'style-src \'unsafe-inline\'; img-src data: https://files.catbox.moe">'
    + '<meta name="referrer" content="no-referrer">'
    + '<style>html,body{margin:0;overflow:hidden}'
    + 'body{padding:14px 8px;text-align:center;color:#e8ecf2;font-family:Arial,sans-serif}'
    + '#tag{display:inline-block}'
    // the one GeoPixels animation that tags use
    + '@keyframes maplibregl-user-location-dot-pulse{0%{transform:scale(1);opacity:1}'
    + '70%{transform:scale(3);opacity:0}to{transform:scale(1);opacity:0}}</style>';

function guildTagFrame(tagHtml) {
    const parsed = new DOMParser().parseFromString(tagHtml, 'text/html'); // nothing runs or loads here
    parsed.querySelectorAll('script, link, meta, base, iframe, frame, object, embed, form')
        .forEach(node => node.remove());
    parsed.querySelectorAll('a, area').forEach(node => node.removeAttribute('href'));

    const frame = document.createElement('iframe');
    frame.className = 'guild-tag-frame';
    frame.title = 'Guild tag';
    frame.tabIndex = -1;
    // allow-same-origin only lets this page measure the frame; scripts stay off
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.addEventListener('load', () => fitTagFrame(frame));
    frame.srcdoc = `${TAG_FRAME_HEAD}<body><div id="tag">${parsed.head.innerHTML}${parsed.body.innerHTML}</div>`;
    return frame;
}

// Shrink a wide tag to the popup and size the frame to it
function fitTagFrame(frame) {
    const tag = frame.contentDocument?.getElementById('tag');
    if (!tag) return;
    const room = frame.clientWidth - 16;
    if (tag.scrollWidth > room) tag.style.zoom = room / tag.scrollWidth;
    // A tag drawn only with shadows has no size to measure, so give it a fixed box
    const height = tag.getBoundingClientRect().height < 2 ? 180
        : frame.contentDocument.body.getBoundingClientRect().height;
    frame.style.height = `${Math.min(220, Math.ceil(height))}px`;
}

// TOP 500 TAB
let colorChart = null;
let currentSort = 'colors'; // 'colors' or 'alpha'
let chartSort = 'popularity'; // 'popularity' | 'hue' | 'saturation' | 'brightness'
let hideChartDefaults = false; // hide GeoPixels default palette from graph
let showDefaultColors = false; // By default, hide the colors everyone has

// The first 29 colors that everyone has by default (from #FFFFFF to #000000)
const DEFAULT_COLORS = [
    '16777215', '16053663', '16763450', '16752412', '16734558', '15146294', '15973314', '16745889',
    '12411773', '13481179', '6966419', '5052749', '11063516', '3065014', '1725276', '7183821',
    '1671876', '10600833', '9095462', '10526880', '7029286', '5263440', '13619320', '1333882',
    '9116964', '12615546', '12884588', '5995292', '0'
];

// GeoPixels default palette as decimal strings (used to filter the chart)
// #FFFFFF #CDB4DB #F3BBC2 #A8D0DC #6D9DCD #1982C4 #A0A0A0 #6B4226 #C07F7A #C49A6C
// #F4F59F #BD637D #CFD078 #4D194D #6A4C93 #505050 #A1C181 #FF85A1 #FF9F1C #8AC926
// #5B7B1C #2EC4B6 #FFCA3A #FF595E #E71D36 #1A535C #145A7A #8B1D24 #000000
const CHART_DEFAULT_COLORS = new Set([
    '16777215','13481179','15973314','11063516','7183821','1671876','10526880','7029286',
    '12615546','12884588','16053663','12411773','13619320','5052749','6966419','5263440',
    '10600833','16745889','16752412','9095462','5995292','3065014','16763450','16734558',
    '15146294','1725276','1333882','9116964','0'
]);

function initTop500() {
    const graphViewBtn = document.getElementById('graphViewBtn');
    const userViewBtn = document.getElementById('userViewBtn');
    const graphView = document.getElementById('graphView');
    const userView = document.getElementById('userView');
    const sortByColorsBtn = document.getElementById('sortByColorsBtn');
    const sortAlphaBtn = document.getElementById('sortAlphaBtn');
    const showDefaultColorsCheckbox = document.getElementById('showDefaultColors');

    graphViewBtn.addEventListener('click', () => {
        graphViewBtn.classList.add('active');
        userViewBtn.classList.remove('active');
        graphView.classList.remove('hidden');
        userView.classList.add('hidden');
    });

    userViewBtn.addEventListener('click', () => {
        userViewBtn.classList.add('active');
        graphViewBtn.classList.remove('active');
        userView.classList.remove('hidden');
        graphView.classList.add('hidden');
        renderUserGrid();
    });

    sortByColorsBtn.addEventListener('click', () => {
        currentSort = 'colors';
        sortByColorsBtn.classList.add('active');
        sortAlphaBtn.classList.remove('active');
        renderUserGrid();
    });

    sortAlphaBtn.addEventListener('click', () => {
        currentSort = 'alpha';
        sortAlphaBtn.classList.add('active');
        sortByColorsBtn.classList.remove('active');
        renderUserGrid();
    });

    showDefaultColorsCheckbox.addEventListener('change', () => {
        showDefaultColors = showDefaultColorsCheckbox.checked;
        renderUserGrid();
    });

    const hideChartDefaultsCheckbox = document.getElementById('hideChartDefaults');
    hideChartDefaultsCheckbox.addEventListener('change', () => {
        hideChartDefaults = hideChartDefaultsCheckbox.checked;
        renderColorChart();
    });

    // Chart sort buttons
    const chartSortBtns = [
        { id: 'sortChartPopularityBtn', mode: 'popularity' },
        { id: 'sortChartHueBtn',        mode: 'hue' },
        { id: 'sortChartSaturationBtn', mode: 'saturation' },
        { id: 'sortChartBrightnessBtn', mode: 'brightness' }
    ];
    chartSortBtns.forEach(({ id, mode }) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        btn.addEventListener('click', () => {
            chartSort = mode;
            chartSortBtns.forEach(b => document.getElementById(b.id)?.classList.remove('active'));
            btn.classList.add('active');
            renderColorChart();
        });
    });

    renderColorChart();
}

function renderColorChart() {
    const ctx = document.getElementById('colorChart').getContext('2d');

    // Always start with top 500 by popularity, optionally filtering defaults
    let top500 = Object.entries(processedData.colorCounts)
        .sort((a, b) => b[1] - a[1]);
    if (hideChartDefaults) {
        top500 = top500.filter(([color]) => !CHART_DEFAULT_COLORS.has(color));
    }
    top500 = top500.slice(0, 500);

    // Re-sort the top-500 set based on chartSort
    const sortedColors = [...top500].sort(([aColor, aCount], [bColor, bCount]) => {
        if (chartSort === 'hue') {
            const aH = hexToHsl(decimalToHex(aColor)).h;
            const bH = hexToHsl(decimalToHex(bColor)).h;
            return aH - bH;
        }
        if (chartSort === 'saturation') {
            const aS = hexToHsl(decimalToHex(aColor)).s;
            const bS = hexToHsl(decimalToHex(bColor)).s;
            return bS - aS; // most saturated first
        }
        if (chartSort === 'brightness') {
            const aL = hexToHsl(decimalToHex(aColor)).l;
            const bL = hexToHsl(decimalToHex(bColor)).l;
            return bL - aL; // brightest first
        }
        // default: popularity (already sorted)
        return 0;
    });

    const labels = sortedColors.map(([color]) => decimalToHex(color));
    const data = sortedColors.map(([, count]) => count);
    const hexColors = sortedColors.map(([color]) => decimalToHex(color));
    // Each bar is painted its actual color; slightly transparent so dark colors stay visible
    const backgroundColors = hexColors.map(hex => hex + 'dd');

    // Update textarea with hex values
    const hexTextarea = document.getElementById('hexTextarea');
    if (hexTextarea) {
        hexTextarea.value = labels.join(', ');
    }

    // Render the color-strip palette preview below the chart
    const colorStrip = document.getElementById('colorStrip');
    if (colorStrip && hexColors.length) {
        const stops = hexColors
            .map((c, i) => `${c} ${(i / (hexColors.length - 1) * 100).toFixed(2)}%`)
            .join(', ');
        colorStrip.style.background = `linear-gradient(to right, ${stops})`;
    }

    if (colorChart) {
        colorChart.destroy();
    }

    colorChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Owners',
                data: data,
                backgroundColor: backgroundColors,
                borderColor: hexColors,
                borderWidth: 0,
                borderRadius: 2,
                borderSkipped: false
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            animation: {
                duration: 500,
                easing: 'easeOutQuart'
            },
            plugins: {
                legend: { display: false },
                title: {
                    display: true,
                    text: (() => {
                        const labels = { popularity: 'ranked by number of owners', hue: 'sorted by hue', saturation: 'sorted by saturation (most vivid first)', brightness: 'sorted by brightness (lightest first)' };
                        return `Top 500 colors · ${labels[chartSort] || 'ranked by number of owners'}`;
                    })(),
                    color: '#6b7280',
                    font: { size: 12, weight: 'normal' },
                    padding: { top: 0, bottom: 14 }
                },
                tooltip: {
                    backgroundColor: '#1e2127',
                    titleColor: '#e2e5e8',
                    bodyColor: '#9ca3af',
                    borderColor: '#44474d',
                    borderWidth: 1,
                    padding: 10,
                    callbacks: {
                        title: function(context) {
                            const hex = context[0].label;
                            const idx = context[0].dataIndex;
                            const rankLabel = chartSort === 'popularity'
                                ? `Rank #${idx + 1}  ·  ${hex}`
                                : hex;
                            return rankLabel;
                        },
                        label: function(context) {
                            const n = context.parsed.y;
                            return `  ${n} owner${n !== 1 ? 's' : ''}`;
                        },
                        labelColor: function(context) {
                            const color = context.dataset.borderColor[context.dataIndex];
                            return {
                                borderColor: color,
                                backgroundColor: color,
                                borderRadius: 3
                            };
                        }
                    }
                }
            },
            scales: {
                x: { display: false },
                y: {
                    grid: { color: '#33363c' },
                    ticks: { color: '#9ca3af' },
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: 'Owners',
                        color: '#6b7280',
                        font: { size: 11 }
                    }
                }
            }
        }
    });
}

function renderUserGrid() {
    const userGrid = document.getElementById('userGrid');
    
    // Get top 500 colors
    let sortedColors = Object.entries(processedData.colorCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 500);

    // Filter out default colors if checkbox is not checked
    if (!showDefaultColors) {
        sortedColors = sortedColors.filter(([color]) => !DEFAULT_COLORS.includes(color));
    }

    const colors = sortedColors.map(([color]) => color);

    // Sort users based on current sort mode
    let sortedUsers = [...processedData.users];
    if (currentSort === 'colors') {
        // Sort by number of colors owned in top 500 (descending)
        sortedUsers.sort((a, b) => {
            const aCount = a.colors.filter(c => colors.includes(c)).length;
            const bCount = b.colors.filter(c => colors.includes(c)).length;
            return bCount - aCount;
        });
    } else {
        // Sort alphabetically by username
        sortedUsers.sort((a, b) => {
            const nameA = formatUsername(a).toLowerCase();
            const nameB = formatUsername(b).toLowerCase();
            return nameA.localeCompare(nameB);
        });
    }

    // Create table HTML
    let html = '<table class="grid-table"><thead><tr><th>User</th>';
    colors.forEach(color => {
        const hex = decimalToHex(color);
        html += `<th class="color-header" data-hex="${hex}" style="background-color: ${hex}; width: 20px; cursor: pointer;">
            <span class="color-tooltip">${hex}</span>
        </th>`;
    });
    html += '</tr></thead><tbody>';

    sortedUsers.forEach(user => {
        html += `<tr><td class="color-label"><span class="user-name" data-user-id="${user.id}">${formatUsername(user)}</span></td>`;
        colors.forEach(color => {
            const owned = user.colors.includes(color);
            if (owned) {
                html += `<td><div class="grid-cell" style="background-color: ${decimalToHex(color)};"></div></td>`;
            } else {
                html += `<td></td>`;
            }
        });
        html += '</tr>';
    });

    html += '</tbody></table>';
    userGrid.innerHTML = html;
    
    // Add click handlers to color headers
    document.querySelectorAll('.color-header').forEach(header => {
        header.addEventListener('click', function() {
            const hex = this.getAttribute('data-hex');
            copyToClipboard(hex, `Copied ${hex}`);
        });
    });
}

// MY TOP PARTNERS TAB
let partnerShowDefault = false;
let partnerComparisonMode = 'most';

function initTopPartners() {
    const userSelect = document.getElementById('partnerUserSelect');
    const showDefaultCheckbox = document.getElementById('partnerShowDefault');
    const mostCommonBtn = document.getElementById('mostCommonBtn');
    const leastCommonBtn = document.getElementById('leastCommonBtn');

    // Populate dropdown alphabetically
    const sorted = [...processedData.users].sort((a, b) =>
        formatUsername(a).toLowerCase().localeCompare(formatUsername(b).toLowerCase())
    );
    sorted.forEach(user => {
        const option = document.createElement('option');
        option.value = user.id;
        option.textContent = formatUsername(user);
        userSelect.appendChild(option);
    });

    userSelect.addEventListener('change', (e) => {
        if (e.target.value) showTopPartners(parseInt(e.target.value));
    });

    showDefaultCheckbox.addEventListener('change', () => {
        partnerShowDefault = showDefaultCheckbox.checked;
        if (userSelect.value) showTopPartners(parseInt(userSelect.value));
    });

    mostCommonBtn.addEventListener('click', () => {
        partnerComparisonMode = 'most';
        mostCommonBtn.classList.add('active');
        leastCommonBtn.classList.remove('active');
        if (userSelect.value) showTopPartners(parseInt(userSelect.value));
    });

    leastCommonBtn.addEventListener('click', () => {
        partnerComparisonMode = 'least';
        leastCommonBtn.classList.add('active');
        mostCommonBtn.classList.remove('active');
        if (userSelect.value) showTopPartners(parseInt(userSelect.value));
    });
}

function showTopPartners(userId) {
    const container = document.getElementById('partnerResults');
    const me = processedData.users.find(u => u.id === userId);
    if (!me) return;

    const myColors = processedData.userColors[userId];
    const comparisons = [];

    processedData.users.forEach(other => {
        if (other.id === userId) return;
        const otherColors = processedData.userColors[other.id];
        let intersection = new Set([...myColors].filter(c => otherColors.has(c)));
        if (!partnerShowDefault) {
            intersection = new Set([...intersection].filter(c => !DEFAULT_COLORS.includes(c)));
        }
        const inCommon = intersection.size;
        const notInCommon = (myColors.size - inCommon) + (otherColors.size - inCommon);
        comparisons.push({
            user: other,
            inCommon: inCommon,
            notInCommon: notInCommon,
            sharedColors: Array.from(intersection)
        });
    });

    // Sort based on mode
    if (partnerComparisonMode === 'most') {
        comparisons.sort((a, b) => b.inCommon - a.inCommon);
    } else {
        comparisons.sort((a, b) => b.notInCommon - a.notInCommon);
    }

    // #1 partner is always the user with most colors in common
    const mostSorted = [...comparisons].sort((a, b) => b.inCommon - a.inCommon);
    const best = mostSorted[0];

    if (!best) {
        container.innerHTML = '<p class="empty-state">No partner found.</p>';
        return;
    }

    const bestPartnerColors = processedData.userColors[best.user.id];

    // Colors only I own vs best partner
    let onlyMine = [...myColors].filter(c => !bestPartnerColors.has(c));
    let onlyTheirs = [...bestPartnerColors].filter(c => !myColors.has(c));
    if (!partnerShowDefault) {
        onlyMine = onlyMine.filter(c => !DEFAULT_COLORS.includes(c));
        onlyTheirs = onlyTheirs.filter(c => !DEFAULT_COLORS.includes(c));
    }

    function renderColorGrid(colors) {
        if (colors.length === 0) return '<p class="empty-state">None</p>';
        return `<div class="color-samples" style="margin-top:10px;">
            ${colors.map(c =>
                `<div class="color-sample" style="background-color:${decimalToHex(c)};" title="${decimalToHex(c)}"></div>`
            ).join('')}
        </div>`;
    }

    function copyBtnHtml(colors) {
        if (colors.length === 0) return '';
        return `<button class="copy-btn" data-colors="${colors.join(',')}" title="Copy colors">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M13.5 5.5h-8A1.5 1.5 0 0 0 4 7v8a1.5 1.5 0 0 0 1.5 1.5h8A1.5 1.5 0 0 0 15 15V7a1.5 1.5 0 0 0-1.5-1.5z" stroke="currentColor" stroke-width="1.5"/>
                <path d="M3 10.5H2.5A1.5 1.5 0 0 1 1 9V1.5A1.5 1.5 0 0 1 2.5 0h8A1.5 1.5 0 0 1 12 1.5V2" stroke="currentColor" stroke-width="1.5"/>
            </svg>
        </button>`;
    }

    let html = '';

    // Hero section for #1 partner (only in "most" mode)
    if (partnerComparisonMode === 'most') {
        html += `
            <div class="partner-hero">
                <div class="partner-label">Your #1 Partner</div>
                <div class="partner-name user-name" data-user-id="${best.user.id}">${formatUsername(best.user)}</div>
                <div class="partner-stat"><strong>${best.inCommon}</strong> colors co-owned</div>
            </div>

            <div class="partner-section">
                <div class="section-header">
                    <h3>Co-Owned Colors (${best.sharedColors.length})</h3>
                    ${copyBtnHtml(best.sharedColors)}
                </div>
                ${renderColorGrid(best.sharedColors)}
            </div>

            <div class="partner-columns">
                <div class="partner-section">
                    <div class="section-header">
                        <h3>Only ${formatUsername(me)} (${onlyMine.length})</h3>
                        ${copyBtnHtml(onlyMine)}
                    </div>
                    ${renderColorGrid(onlyMine)}
                </div>
                <div class="partner-section">
                    <div class="section-header">
                        <h3>Only ${formatUsername(best.user)} (${onlyTheirs.length})</h3>
                        ${copyBtnHtml(onlyTheirs)}
                    </div>
                    ${renderColorGrid(onlyTheirs)}
                </div>
            </div>
        `;
    }

    // Runner-ups / least-common list
    const startIdx = (partnerComparisonMode === 'most') ? 1 : 0;
    const runnersToShow = comparisons.slice(startIdx, startIdx + 19);

    if (runnersToShow.length > 0) {
        const modeLabel = partnerComparisonMode === 'most' ? 'Runner-Ups' : 'Least Colors in Common';
        html += `<h2 class="runner-ups-heading">${modeLabel}</h2>`;

        runnersToShow.forEach(comp => {
            const metric = partnerComparisonMode === 'most' ? comp.inCommon : comp.notInCommon;
            const metricLabel = partnerComparisonMode === 'most' ? 'colors in common' : 'colors NOT in common';

            html += `
                <div class="comparison-result">
                    <div class="result-header">
                        <div class="user-name" data-user-id="${comp.user.id}">${formatUsername(comp.user)}</div>
                        ${partnerComparisonMode === 'most' && comp.sharedColors.length > 0 ? copyBtnHtml(comp.sharedColors) : ''}
                    </div>
                    <div class="stats">
                        <strong>${metric}</strong> ${metricLabel}
                    </div>
                    ${partnerComparisonMode === 'most' && comp.sharedColors.length > 0 ? `
                        <div class="color-samples" id="colors-${comp.user.id}">
                            ${comp.sharedColors.slice(0, 10).map(color =>
                                `<div class="color-sample" style="background-color: ${decimalToHex(color)};" title="${decimalToHex(color)}"></div>`
                            ).join('')}
                        </div>
                        ${comp.sharedColors.length > 10 ? `<span class="show-more" style="cursor: pointer; color: #5865f2; font-size: 0.9em;" data-user-id="${comp.user.id}" data-colors="${comp.sharedColors.map(c => decimalToHex(c)).join(',')}">
                            +${comp.sharedColors.length - 10} more</span>` : ''}
                    ` : ''}
                </div>
            `;
        });
    }

    container.innerHTML = html;

    // Copy button handlers
    container.querySelectorAll('.copy-btn').forEach(btn => {
        btn.addEventListener('click', function(e) {
            e.stopPropagation();
            const colors = this.getAttribute('data-colors').split(',');
            const hexColors = colors.map(c => decimalToHex(c)).join(', ');
            copyToClipboard(hexColors, `Copied ${colors.length} colors!`);
        });
    });

    // Show-more/show-less handlers
    container.querySelectorAll('.show-more').forEach(span => {
        span.addEventListener('click', function() {
            const uid = this.getAttribute('data-user-id');
            const hexValues = this.getAttribute('data-colors');
            const colorContainer = document.getElementById(`colors-${uid}`);

            if (colorContainer.classList.contains('expanded')) {
                const colors = hexValues.split(',').slice(0, 10);
                colorContainer.innerHTML = colors.map(hex =>
                    `<div class="color-sample" style="background-color: ${hex};" title="${hex}"></div>`
                ).join('');
                colorContainer.classList.remove('expanded');
                this.textContent = `+${hexValues.split(',').length - 10} more`;
            } else {
                const colors = hexValues.split(',');
                colorContainer.innerHTML = colors.map(hex =>
                    `<div class="color-sample" style="background-color: ${hex};" title="${hex}"></div>`
                ).join('');
                colorContainer.classList.add('expanded');
                this.textContent = 'Show less';
            }
        });
    });
}

// RANKINGS TAB
function initRankings() {
    renderMostColorsRanking();
    renderMostSharedRanking();
    renderMostUniqueRanking();
    renderLevelRanking();
}

function renderMostColorsRanking() {
    const tbody = document.querySelector('#mostColorsTable tbody');
    
    const sorted = [...processedData.users]
        .sort((a, b) => b.colors.length - a.colors.length)
        .slice(0, 50);

    let html = '';
    sorted.forEach((user, index) => {
        html += `
            <tr>
                <td>${index + 1}</td>
                <td><span class="user-name" data-user-id="${user.id}">${formatUsername(user)}</span></td>
                <td>${user.colors.length}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

function renderMostSharedRanking() {
    const tbody = document.querySelector('#mostSharedTable tbody');
    
    // Calculate total shared colors for each user
    const sharedCounts = processedData.users.map(user => {
        let totalShared = 0;
        const userColors = processedData.userColors[user.id];

        processedData.users.forEach(otherUser => {
            if (otherUser.id === user.id) return;
            const otherColors = processedData.userColors[otherUser.id];
            const intersection = [...userColors].filter(c => otherColors.has(c));
            totalShared += intersection.length;
        });

        return {
            user: user,
            totalShared: totalShared
        };
    });

    const sorted = sharedCounts.sort((a, b) => b.totalShared - a.totalShared).slice(0, 50);

    let html = '';
    sorted.forEach((item, index) => {
        html += `
            <tr>
                <td>${index + 1}</td>
                <td><span class="user-name" data-user-id="${item.user.id}">${formatUsername(item.user)}</span></td>
                <td>${item.totalShared}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

function renderMostUniqueRanking() {
    const tbody = document.querySelector('#mostUniqueTable tbody');
    
    // Calculate unique colors for each user
    const uniqueCounts = processedData.users.map(user => {
        const userColors = processedData.userColors[user.id];
        let uniqueColors = 0;

        userColors.forEach(color => {
            if (processedData.colorCounts[color] === 1) {
                uniqueColors++;
            }
        });

        return {
            user: user,
            uniqueColors: uniqueColors
        };
    });

    const sorted = uniqueCounts.sort((a, b) => b.uniqueColors - a.uniqueColors).slice(0, 50);

    let html = '';
    sorted.forEach((item, index) => {
        html += `
            <tr>
                <td>${index + 1}</td>
                <td><span class="user-name" data-user-id="${item.user.id}">${formatUsername(item.user)}</span></td>
                <td>${item.uniqueColors}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

function renderLevelRanking() {
    const tbody = document.querySelector('#levelTable tbody');

    // Sort by XP (the precise underlying stat) so same-level users break ties correctly
    const sorted = [...processedData.users]
        .sort((a, b) => b.experience - a.experience)
        .slice(0, 50);

    let html = '';
    sorted.forEach((user, index) => {
        html += `
            <tr>
                <td>${index + 1}</td>
                <td><span class="user-name" data-user-id="${user.id}">${formatUsername(user)}</span></td>
                <td>${user.level}</td>
                <td>${user.experience.toLocaleString()}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

// EVENTS TAB
function escapeHtml(text) {
    return String(text ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

// One section per event, newest first. A new event gets its own data file, named
// here and in EVENT_PATH in scripts/event_data.py, so earlier tables are kept.
// `ended` marks a finished event: its table shows as final instead of "as of".
const EVENTS = [
    { name: 'Christmas 2026', file: 'event_leaderboard.json', ended: 'January 2, 2027' }
];

function finalNote(event) {
    return `final standings · ended ${event.ended}`;
}

// One collapsible section per event; the newest starts open
function loadEventLeaderboards() {
    const list = document.getElementById('eventList');
    EVENTS.forEach((event, index) => {
        const section = document.createElement('details');
        section.className = 'event-section';
        section.open = index === 0;
        section.innerHTML = `
            <summary>${escapeHtml(event.name)}</summary>
            <p class="event-meta">Loading event data…</p>
            <div class="table-scroll" tabindex="0" role="region" aria-label="${escapeHtml(event.name)} leaderboard">
                <table class="global-table">
                    <thead><tr><th>Rank</th><th>User</th><th>Guild</th><th>Level</th><th>Event Pixels</th></tr></thead>
                    <tbody></tbody>
                </table>
            </div>`;
        list.append(section);
        loadEventLeaderboard(event, section);
    });
}

async function loadEventLeaderboard(event, section) {
    const meta = section.querySelector('.event-meta');
    try {
        const response = await fetch(event.file, { cache: 'no-cache' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        const entries = data.entries || [];
        const parts = [`Top ${entries.length} players by event pixels`];
        if (data.participants) parts.push(`${data.participants.toLocaleString()} players with event pixels`);
        if (event.ended) parts.push(finalNote(event));
        else if (data.lastUpdated) parts.push(formatAsOf(data.lastUpdated));
        meta.textContent = parts.join(' · ');
        section.querySelector('tbody').innerHTML = renderPlayerRows(entries, 'p');
        if (data.players) addEventGuildRanking(event, section, data);
    } catch (error) {
        console.error(`Error loading ${event.name} leaderboard:`, error);
        meta.textContent = 'Event data is not available yet.';
    }
}

// EVENT GUILD RANKING: every participant grouped by guild, guilds ordered by
// their players' combined event pixels
function eventPlayers(data) {
    const players = new Map(data.players.map(([id, name, pixels, guild]) => [id, { id, name, pixels, guild }]));
    // The top 100 can be refreshed on its own, so it wins where the two differ
    (data.entries || []).forEach(e => players.set(e.i, { id: e.i, name: e.n, pixels: e.p, guild: e.g }));
    return [...players.values()].sort((a, b) => b.pixels - a.pixels || a.id - b.id);
}

// Players count for the guild they were in when last checked. Past PIXELCONS
// members do not count for PIXELCONS here, unlike elsewhere on the site.
function rankEventGuilds(players) {
    const guilds = new Map();
    players.forEach((player, index) => {
        const name = player.guild;
        if (!name) return;
        if (!guilds.has(name)) guilds.set(name, { name, pixels: 0, players: [] });
        const guild = guilds.get(name);
        guild.pixels += player.pixels;
        guild.players.push({ ...player, rank: index + 1 });
    });
    return [...guilds.values()].sort((a, b) => b.pixels - a.pixels || a.name.localeCompare(b.name));
}

function renderEventGuildRows(guilds, pixelconsGuild, memberIds) {
    return guilds.map((guild, index) => {
        const ours = guild.name === pixelconsGuild;
        const rows = guild.players.map(player => `
            <tr class="event-guild-player" data-guild-index="${index}" hidden>
                <td>#${player.rank}</td>
                <td>${playerLabel(player.id, player.name, memberIds)}</td>
                <td></td>
                <td>${player.pixels.toLocaleString()}</td>
            </tr>`).join('');
        return `
            <tr class="event-guild-row${ours ? ' event-member-row' : ''}" data-guild-index="${index}">
                <td class="rank-${index + 1}">${index + 1}</td>
                <td><button type="button" class="guild-name" aria-expanded="false">${escapeHtml(guild.name)}</button>${ours ? ' <span class="event-member-badge" title="PIXELCONS guild">💛💙</span>' : ''}</td>
                <td>${guild.players.length.toLocaleString()}</td>
                <td>${guild.pixels.toLocaleString()}</td>
            </tr>${rows}`;
    }).join('');
}

// Adds the Players / Guilds switch to an event's section
function addEventGuildRanking(event, section, data) {
    const memberIds = new Set(processedData.users.map(u => u.id));
    const players = eventPlayers(data);
    const guilds = rankEventGuilds(players);
    const unguilded = players.length - guilds.reduce((sum, guild) => sum + guild.players.length, 0);
    const meta = section.querySelector('.event-meta');
    const playerView = section.querySelector('.table-scroll');
    const playerMeta = meta.textContent;
    const parts = [
        `${guilds.length.toLocaleString()} guilds by their players' combined event pixels`,
        `${unguilded.toLocaleString()} of ${players.length.toLocaleString()} players are in no guild`
    ];
    // The top players can be refreshed on their own, so say when the rest were checked
    if (event.ended) {
        parts.push(finalNote(event));
    } else if (data.playersUpdated && data.playersUpdated !== data.lastUpdated) {
        parts.push(`top players ${formatAsOf(data.lastUpdated)}`, `everyone else ${formatAsOf(data.playersUpdated)}`);
    } else if (data.lastUpdated) {
        parts.push(formatAsOf(data.lastUpdated));
    }
    const guildMetaText = parts.join(' · ');

    const toggle = document.createElement('div');
    toggle.className = 'view-toggle';
    toggle.innerHTML = `
        <button type="button" class="toggle-btn active" data-view="players" aria-pressed="true">Players</button>
        <button type="button" class="toggle-btn" data-view="guilds" aria-pressed="false">Guilds</button>`;
    meta.before(toggle);

    const guildView = document.createElement('div');
    guildView.className = 'table-scroll event-guilds';
    guildView.tabIndex = 0;
    guildView.setAttribute('role', 'region');
    guildView.setAttribute('aria-label', `${event.name} guild ranking`);
    guildView.hidden = true;
    guildView.innerHTML = `
        <table class="event-guild-table">
            <thead><tr><th>Rank</th><th>Guild</th><th>Players</th><th>Event Pixels</th></tr></thead>
            <tbody>${renderEventGuildRows(guilds, data.pixelconsGuild, memberIds)}</tbody>
        </table>`;
    playerView.after(guildView);

    toggle.addEventListener('click', click => {
        const button = click.target.closest('button[data-view]');
        if (!button) return;
        const showGuilds = button.dataset.view === 'guilds';
        toggle.querySelectorAll('button').forEach(b => {
            b.classList.toggle('active', b === button);
            b.setAttribute('aria-pressed', String(b === button));
        });
        playerView.hidden = showGuilds;
        guildView.hidden = !showGuilds;
        meta.textContent = showGuilds ? guildMetaText : playerMeta;
    });

    // A guild row opens and closes its players; a player name opens the popup as usual
    guildView.addEventListener('click', click => {
        const row = click.target.closest('.event-guild-row');
        if (!row) return;
        const button = row.querySelector('.guild-name');
        const open = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(open));
        guildView.querySelectorAll(`.event-guild-player[data-guild-index="${row.dataset.guildIndex}"]`)
            .forEach(player => { player.hidden = !open; });
    });
}

// ALL-PLAYER LEADERBOARDS (events, global)
function formatAsOf(timestamp) {
    const d = new Date(timestamp);
    return 'as of ' + d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
        + ' · ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

// Name#ID that opens the player's popup; tracked members get a badge
function playerLabel(id, name, memberIds, label = `${escapeHtml(name)}#${id}`) {
    const link = `<span class="user-name" data-user-id="${id}">${label}</span>`;
    return memberIds.has(id)
        ? `${link} <span class="event-member-badge" title="Tracked PIXELCONS member">💛💙</span>`
        : link;
}

// Rows for compact {i, n, g, l, <scoreKey>} entries; tracked members are highlighted and clickable
function renderPlayerRows(entries, scoreKey) {
    const memberIds = new Set(processedData.users.map(u => u.id));
    return entries.map((entry, index) => {
        const isMember = memberIds.has(entry.i);
        return `
            <tr${isMember ? ' class="event-member-row"' : ''}>
                <td>${index + 1}</td>
                <td>${playerLabel(entry.i, entry.n, memberIds)}</td>
                <td>${escapeHtml(entry.g) || '<span class="event-no-guild">—</span>'}</td>
                <td>${entry.l ?? ''}</td>
                <td>${Number(entry[scoreKey]).toLocaleString()}</td>
            </tr>
        `;
    }).join('');
}

// GUILDS TAB
// Rows are {n: name, m: members, c: member limit, x: guild XP, j: join setting,
// o: owner IDs, p: PIXELCONS}. Guilds GeoPixels leaves out of guild search have
// no c, x or j.
let guildData = null;

async function loadGuildLeaderboard() {
    const meta = document.getElementById('guildMeta');
    try {
        const response = await fetch('guild_leaderboard.json', { cache: 'no-cache' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        guildData = await response.json();
    } catch (error) {
        console.error('Error loading guild leaderboard:', error);
        meta.textContent = 'Guild data is not available right now.';
        return;
    }
    guildData.guilds.forEach(guild => { guild.searchName = normalizeName(guild.n); });
    setGuildRanks(guildData.guilds);
    const updateSortOptions = setupSearchControls({
        search: document.getElementById('guildSearch'),
        sort: document.getElementById('guildSort'),
        filters: document.getElementById('guildFilters'),
        clear: document.getElementById('guildFilterClear'),
        defaultSort: 'x',
        apply: renderGuildLeaderboard
    });
    document.querySelector('#guildTable tbody').addEventListener('click', event => {
        const row = event.target.closest('tr[data-guild]');
        if (row) showGuildModal(row.dataset.guild);
    });
    updateSortOptions(); // something may have been typed while the data loaded
    renderGuildLeaderboard();
}

// The sorts: x guild XP, m members, a XP per member (worked out here, not in the
// file). The labels name the ranking in the line above the table.
const GUILD_SORTS = { x: 'XP', m: 'members', a: 'XP per member' };

// null means there is nothing to rank or filter the guild by
function guildValue(guild, key) {
    if (key !== 'a') return guild[key];
    return guild.x === null || !guild.m ? null : guild.x / guild.m;
}

// Highest first, unpublished XP last; ties go to the higher guild XP
function compareGuilds(key) {
    const value = (guild, by) => guildValue(guild, by) ?? -1;
    return (a, b) => value(b, key) - value(a, key)
        || value(b, 'x') - value(a, 'x')
        || value(b, 'm') - value(a, 'm')
        || a.n.localeCompare(b.n);
}

// Each guild's place among all guilds for each sort, which searching and filtering keep
function setGuildRanks(guilds) {
    guilds.forEach(guild => { guild.ranks = {}; });
    Object.keys(GUILD_SORTS).forEach(key => {
        [...guilds].sort(compareGuilds(key)).forEach((guild, index) => {
            guild.ranks[key] = guildValue(guild, key) === null ? null : index + 1;
        });
    });
}

// XP per member is filtered as the whole number the table shows
function activeGuildFilters() {
    return rangeFilters([
        ['guildMembers', guild => guild.m],
        ['guildXp', guild => guild.x],
        ['guildPerMember', guild => guild.x === null || !guild.m ? null : Math.round(guild.x / guild.m)]
    ]);
}

function renderGuildLeaderboard() {
    const sort = document.getElementById('guildSort').value;
    const key = sort in GUILD_SORTS ? sort : 'x'; // best match keeps the XP rank
    const filters = activeGuildFilters();
    showFilterCount('guildFilterCount', filters.length);
    const query = normalizeName(document.getElementById('guildSearch').value);
    let guilds = [...guildData.guilds].sort(compareGuilds(key))
        .filter(guild => filters.every(passes => passes(guild)));
    if (query) guilds = searchItems(guilds, guild => fuzzyScore(guild.searchName, query), sort === 'match');

    const total = guildData.guilds.length.toLocaleString();
    const count = query || filters.length
        ? `${guilds.length.toLocaleString()} of ${total} guilds match`
        : `${total} guilds`;
    const parts = [count, `ranked by ${GUILD_SORTS[key]}`, formatAsOf(guildData.lastUpdated)];
    const unlisted = guildData.guilds.filter(guild => guild.x === null).length;
    if (unlisted) parts.push(`GeoPixels publishes no XP for ${unlisted} guilds`);
    document.getElementById('guildMeta').textContent = parts.join(' · ');

    document.getElementById('guildEmpty').hidden = guilds.length > 0;
    document.querySelector('#guilds .table-scroll').hidden = guilds.length === 0;

    const none = '<span class="event-no-guild">—</span>';
    document.querySelector('#guildTable tbody').innerHTML = guilds.map(guild => {
        const rank = guild.ranks[key];
        const perMember = guildValue(guild, 'a');
        return `
        <tr data-guild="${escapeHtml(guild.n)}"${guild.p ? ' class="event-member-row"' : ''}>
            <td${rank && rank <= 3 ? ` class="rank-${rank}"` : ''}>${rank ?? none}</td>
            <td><button type="button" class="guild-name">${escapeHtml(guild.n)}</button>${guild.p ? ' <span class="event-member-badge" title="PIXELCONS guild">💛💙</span>' : ''}</td>
            <td>${guild.m.toLocaleString()}${guild.c ? `<span class="guild-limit"> / ${guild.c.toLocaleString()}</span>` : ''}</td>
            <td>${guild.x === null ? none : guild.x.toLocaleString()}</td>
            <td>${perMember === null ? none : Math.round(perMember).toLocaleString()}</td>
        </tr>
    `;
    }).join('');
}

// GUILD POPUP: what guild_leaderboard.json holds about a guild, then its tag,
// owner and current members once those files have loaded
const JOIN_SETTINGS = ['Closed', 'Apply to join', 'Open to anyone']; // GeoPixels' 0, 1, 2

async function showGuildModal(name) {
    const guild = guildData.guilds.find(g => g.n === name);
    if (!guild) return;
    const modal = document.getElementById('userModal');
    const modalContent = document.getElementById('modalUserInfo');
    const request = ++modalRequest;

    const facts = [
        ['Rank by XP', guild.x === null ? 'Not ranked' : 1 + guildData.guilds.filter(other => other.x > guild.x).length],
        ['Guild XP', guild.x === null ? 'Not published' : guild.x.toLocaleString()],
        ['Members', guild.m.toLocaleString() + (guild.c ? ` / ${guild.c.toLocaleString()}` : '')]
    ];
    if (JOIN_SETTINGS[guild.j]) facts.push(['Joining', JOIN_SETTINGS[guild.j]]);

    modalContent.innerHTML = `<h2>${escapeHtml(guild.n)}${guild.p ? ' 💛💙' : ''}</h2>`
        + facts.map(([label, value]) => `<p><strong>${label}:</strong> ${value}</p>`).join('')
        + '<p class="guild-owners" hidden></p>'
        + (guild.x === null ? '<p>GeoPixels leaves this guild out of its guild search, so it publishes no XP or join setting for it.</p>' : '')
        + '<div class="guild-members"><p>Loading members…</p></div>';
    modalContent.scrollTop = 0;
    modal.classList.add('show');

    openUserDirectory();
    const [guilds] = await Promise.all([loadUserGuilds(), userDirectory]);
    if (request !== modalRequest) return; // something else was clicked meanwhile

    const list = modalContent.querySelector('.guild-members');
    const tag = guilds?.guilds.find(g => g.n === guild.n)?.t;
    if (tag) {
        const box = document.createElement('div');
        box.className = 'guild-tag';
        box.innerHTML = '<strong>Guild Tag:</strong>';
        list.before(box);
        box.append(guildTagFrame(tag));
    }

    const members = directoryUsers.filter(user => user.guild === guild.n); // in XP order
    if (!members.length) {
        list.innerHTML = '<p>The member list is not available right now.</p>';
        return;
    }
    const memberIds = new Set(processedData.users.map(u => u.id));
    const label = user => playerLabel(user.id, user.name, memberIds, escapeHtml(user.name || '(no name)'));

    const owners = members.filter(user => guild.o?.includes(user.id));
    if (owners.length) {
        const line = modalContent.querySelector('.guild-owners');
        line.innerHTML = `<strong>${owners.length === 1 ? 'Owner' : 'Owners'}:</strong> ${owners.map(label).join(', ')}`;
        line.hidden = false;
    }

    list.innerHTML = `
        <h3>Members</h3>
        <div class="table-scroll" tabindex="0" role="region" aria-label="Guild members">
            <table>
                <thead><tr><th>#</th><th>User</th><th>Level</th><th>XP</th><th>Colors</th></tr></thead>
                <tbody>${members.map((user, index) => `
                    <tr>
                        <td>${index + 1}</td>
                        <td>${label(user)}</td>
                        <td>${user.level}</td>
                        <td>${user.xp.toLocaleString()}</td>
                        <td>${user.colors?.toLocaleString() ?? '<span class="event-no-guild">—</span>'}</td>
                    </tr>`).join('')}
                </tbody>
            </table>
        </div>`;
}

// GLOBAL RANKINGS PAGE (tab id 'users', which old links use)
const USER_PAGE_SIZE = 100;
const GEOPIXELS_TRACKING_START = '2025-09-27'; // earlier join dates were not recorded
let userDirectory = null; // promise while loading or loaded, so the file is fetched once
let directoryUsers = [];
let matchedUsers = [];
let userPage = 1;
let directoryAsOf = '';
// The scores a player can be ranked by; other sorts keep the XP rank
const RANKED_BY = { xp: 'XP', level: 'level', colors: 'colors owned' };

function rankKey() {
    const key = document.getElementById('userSort').value.split('-')[0];
    return key in RANKED_BY ? key : 'xp';
}

// Each player's place among all players for each score; equal scores share a place
function setRanks(users) {
    Object.keys(RANKED_BY).forEach(key => {
        const places = new Map();
        users.map(user => user[key]).sort((a, b) => b - a)
            .forEach((value, i) => { if (!places.has(value)) places.set(value, i + 1); });
        users.forEach(user => { user[`${key}Rank`] = user[key] === null ? null : places.get(user[key]); });
    });
}

// Colors owned by player ID, from user_colors.json; null if it cannot be loaded
async function loadUserColors() {
    try {
        const response = await fetch('user_colors.json', { cache: 'no-cache' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()).counts;
    } catch (error) {
        console.error('Error loading color counts:', error);
        return null;
    }
}

// The directory is large, so it loads the first time the tab is opened
function openUserDirectory() {
    if (!userDirectory) userDirectory = loadUserDirectory();
}

async function loadUserDirectory() {
    try {
        const [response, guilds, colors] = await Promise.all([
            fetch('user_directory.json', { cache: 'no-cache' }),
            loadUserGuilds(),
            loadUserColors()
        ]);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        const tracked = new Set(processedData.users.map(u => u.id));
        directoryUsers = data.users.map(row => {
            const user = Object.fromEntries(data.fields.map((field, i) => [field, row[i]]));
            user.searchName = normalizeName(user.name);
            user.handles = [user.discord, user.x, user.reddit].map(normalizeHandle).filter(Boolean);
            user.joined = joinDay(user.joined);
            user.guild = guildOf(guilds, user.id)?.n || '';
            // Searched by guild: the current one, and PIXELCONS for anyone ever tracked in it
            user.guildNames = [user.guild, tracked.has(user.id) ? 'PIXELCONS' : '']
                .map(normalizeName).filter(Boolean);
            user.colors = colors?.[user.id] ?? null;
            return user;
        });
        setRanks(directoryUsers);
        directoryAsOf = formatAsOf(data.lastUpdated);
        filterUsers();
    } catch (error) {
        console.error('Error loading user directory:', error);
        document.getElementById('userMeta').textContent = 'User data is not available right now.';
        userDirectory = null; // reopening the tab tries again
    }
}

function setupUserDirectory() {
    setupSearchControls({
        search: document.getElementById('userSearch'),
        sort: document.getElementById('userSort'),
        filters: document.getElementById('userFilters'),
        clear: document.getElementById('userFilterClear'),
        defaultSort: 'xp-desc',
        apply: () => { if (directoryUsers.length) filterUsers(); }
    });
    document.getElementById('userPager').addEventListener('click', event => {
        const button = event.target.closest('button[data-page]');
        if (!button) return;
        const target = { first: 1, prev: userPage - 1, next: userPage + 1, last: userPageCount() };
        goToUserPage(target[button.dataset.page]);
    });
    document.getElementById('userPage').addEventListener('change', event => {
        goToUserPage(parseInt(event.target.value, 10) || userPage);
    });
    document.querySelector('#userTable tbody').addEventListener('click', event => {
        const button = event.target.closest('.copy-cell');
        if (button) copyToClipboard(button.dataset.copy, `Copied ${button.dataset.copy}`);
    });
}

function normalizeName(text) {
    return String(text ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

// Lower is better, null is no match: exact, prefix, substring, then letters in
// order with gaps ("lpp" finds "lupophile"), tightest run first.
function fuzzyScore(name, query) {
    if (name === query) return 0;
    const at = name.indexOf(query);
    if (at === 0) return 1;
    if (at > 0) return 2;
    let best = null;
    for (let start = name.indexOf(query[0]); start !== -1; start = name.indexOf(query[0], start + 1)) {
        let pos = start;
        for (let i = 1; i < query.length && pos !== -1; i++) pos = name.indexOf(query[i], pos + 1);
        if (pos === -1) break; // later starts cannot match either
        if (best === null || pos - start < best) best = pos - start;
    }
    return best === null ? null : 3 + best;
}

// A social value, or a search for one, cut down to the handle, so "@Some_One",
// "some one" and a profile link all match the same player
function normalizeHandle(text) {
    return normalizeName(text)
        .replace(/^(https?:\/\/)?(www\.)?((x|twitter|reddit)\.com\/)?/, '')
        .replace(/^\/?(u|user)\//, '')
        .replace(/[@_.\-\/]/g, '');
}

// Lower is better, null is no match. Names match as above. Discord, X, Reddit and
// guild names need the typed text in one piece. A handle ranks just behind an
// equally good name. All guild matches score alike, so members stay in XP order.
function searchScore(user, query, handle) {
    let best = fuzzyScore(user.searchName, query);
    const offer = score => { if (best === null || score < best) best = score; };
    for (const social of handle ? user.handles : []) {
        const at = social.indexOf(handle);
        if (at !== -1) offer((social === handle ? 0 : at === 0 ? 1 : 2) + 0.5);
    }
    if (user.guildNames.some(guild => guild.includes(query))) offer(2.9);
    return best;
}

// SEARCH AND FILTERS, shared by the Global Rankings and Guilds pages (names are
// matched with normalizeName and fuzzyScore above)

// Wires a page's search box, sort menu, filter panel and Clear button to apply().
// "Best match" only makes sense while searching: it takes over then unless a sort
// has been picked, and gives way to the page's default sort afterwards. Returns
// the function that sets the menu to match the search box.
function setupSearchControls({ search, sort, filters, clear, defaultSort, apply }) {
    let picked = false; // until a sort is picked, searches show the best match first
    const bestMatch = sort.querySelector('option[value="match"]');
    const updateSortOptions = () => {
        const searching = normalizeName(search.value) !== '';
        bestMatch.hidden = bestMatch.disabled = !searching;
        if (searching && !picked) sort.value = 'match';
        if (!searching && sort.value === 'match') sort.value = defaultSort;
    };
    search.addEventListener('input', () => {
        updateSortOptions();
        apply();
    });
    sort.addEventListener('change', () => {
        picked = sort.value !== 'match';
        apply();
    });
    filters.addEventListener('input', apply);
    clear.addEventListener('click', () => {
        filters.querySelectorAll('input').forEach(input => {
            if (input.type === 'checkbox') input.checked = false;
            else input.value = '';
        });
        apply();
    });
    return updateSortOptions;
}

// The items that match a search: best matches first when asked, else in the
// order given. The sort is stable, so equal matches keep that order too.
function searchItems(items, score, bestFirst) {
    const matches = items
        .map(item => ({ item, score: score(item) }))
        .filter(match => match.score !== null);
    if (bestFirst) matches.sort((a, b) => a.score - b.score);
    return matches.map(match => match.item);
}

// 'YYYY-MM-DD', which also compares correctly as text; '' when not recorded
function joinDay(value) {
    const day = /^\d{4}-\d{2}-\d{2}/.exec(value || '')?.[0] || '';
    return day && day < GEOPIXELS_TRACKING_START ? GEOPIXELS_TRACKING_START : day;
}

// "1,500", "500k" and "1.5m" all work. '' is no limit, NaN is not a number.
function parseAmount(text) {
    const value = text.replace(/[,\s]/g, '').toLowerCase();
    if (!value) return '';
    const match = /^(\d+\.?\d*|\.\d+)([km]?)$/.exec(value);
    return match ? Math.round(match[1] * { '': 1, k: 1e3, m: 1e6 }[match[2]]) : NaN;
}

// X and Reddit count only when the text is a usable handle, not a note like "No edits!"
const SOCIAL_FILTERS = {
    hasDiscord: user => Boolean(user.discord),
    hasX: user => xUrl(user.x) !== null,
    hasReddit: user => redditUrl(user.reddit) !== null
};

// One limit box: '' when empty or unusable, which also marks it as bad
function readLimit(id) {
    const input = document.getElementById(id);
    const value = input.type === 'date' ? input.value : parseAmount(input.value);
    const invalid = Number.isNaN(value);
    input.setAttribute('aria-invalid', String(invalid));
    return invalid ? '' : value;
}

// Tests for the min/max pairs that have a usable limit. Each range is
// [id before "Min" and "Max", value of an item]; an item with no value ('' or
// null) is left out once a limit is set on it.
function rangeFilters(ranges) {
    return ranges
        .map(([id, valueOf]) => ({ valueOf, min: readLimit(`${id}Min`), max: readLimit(`${id}Max`) }))
        .filter(({ min, max }) => min !== '' || max !== '')
        .map(({ valueOf, min, max }) => item => {
            const value = valueOf(item);
            return value !== '' && value !== null && (min === '' || value >= min) && (max === '' || value <= max);
        });
}

// The "(n on)" beside a filter panel's title
function showFilterCount(id, count) {
    document.getElementById(id).textContent = count ? ` (${count} on)` : '';
}

// Reads the filter controls into a list of tests, skipping empty or invalid limits
function activeUserFilters() {
    const ranges = rangeFilters(['xp', 'level', 'joined', 'id'].map(key => [key, user => user[key]]));
    const socials = Object.keys(SOCIAL_FILTERS)
        .filter(id => document.getElementById(id).checked)
        .map(id => SOCIAL_FILTERS[id]);
    return [...ranges, ...socials];
}

// Returns a sorted copy. The sort is stable and the directory is in XP order,
// so XP and level ties stay highest XP first.
function sortUsers(users, sort) {
    const [key, direction] = sort.split('-');
    const sign = direction === 'asc' ? 1 : -1;
    if (key !== 'joined') return [...users].sort((a, b) => sign * (a[key] - b[key]));
    // Dates are whole days. IDs are handed out in order, so they settle the order
    // within a day. Unrecorded dates go last either way.
    return [...users].sort((a, b) => {
        if (!a.joined !== !b.joined) return a.joined ? -1 : 1;
        if (a.joined !== b.joined) return a.joined < b.joined ? -sign : sign;
        return sign * (a.id - b.id);
    });
}

function filterUsers() {
    const sort = document.getElementById('userSort').value;
    const filters = activeUserFilters();
    const candidates = filters.length
        ? directoryUsers.filter(user => filters.every(passes => passes(user)))
        : directoryUsers;
    showFilterCount('userFilterCount', filters.length);
    const query = normalizeName(document.getElementById('userSearch').value);
    if (query) {
        const handle = normalizeHandle(query);
        // Equal matches stay in XP order
        matchedUsers = searchItems(candidates, user => searchScore(user, query, handle), sort === 'match');
    } else {
        matchedUsers = candidates;
    }
    if (sort !== 'match') matchedUsers = sortUsers(matchedUsers, sort);
    const total = directoryUsers.length.toLocaleString();
    const count = query || filters.length
        ? `${matchedUsers.length.toLocaleString()} of ${total} players match`
        : `${total} players`;
    document.getElementById('userMeta').textContent = `${count} · ranked by ${RANKED_BY[rankKey()]} · ${directoryAsOf}`;
    showUserPage(1);
}

function userPageCount() {
    return Math.max(1, Math.ceil(matchedUsers.length / USER_PAGE_SIZE));
}

function goToUserPage(page) {
    showUserPage(page);
    document.querySelector('#users .ranking-section').scrollIntoView({ block: 'start' });
}

function showUserPage(page) {
    const pages = userPageCount();
    userPage = Math.min(Math.max(1, page), pages);
    const start = (userPage - 1) * USER_PAGE_SIZE;
    const rows = matchedUsers.slice(start, start + USER_PAGE_SIZE);
    const memberIds = new Set(processedData.users.map(u => u.id));
    document.querySelector('#userTable tbody').innerHTML =
        rows.map(user => renderUserRow(user, memberIds)).join('');

    const pager = document.getElementById('userPager');
    pager.hidden = pages === 1;
    const input = document.getElementById('userPage');
    input.max = pages;
    input.value = userPage;
    document.getElementById('userPageCount').textContent = pages.toLocaleString();
    pager.querySelectorAll('[data-page="first"], [data-page="prev"]').forEach(b => { b.disabled = userPage === 1; });
    pager.querySelectorAll('[data-page="next"], [data-page="last"]').forEach(b => { b.disabled = userPage === pages; });
}

function renderUserRow(user, memberIds) {
    const none = '<span class="event-no-guild">—</span>';
    const link = (value, url) => {
        if (!value) return none;
        return url
            ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer nofollow">${escapeHtml(value)}</a>`
            : escapeHtml(value);
    };
    const copyable = (value, title) => value
        ? `<button type="button" class="copy-cell" data-copy="${escapeHtml(value)}" title="${title}">${escapeHtml(value)}</button>`
        : none;
    const name = user.searchName ? escapeHtml(user.name) : '<span class="event-no-guild">(no name)</span>';
    const place = user[`${rankKey()}Rank`];
    return `
        <tr>
            <td${place <= 3 ? ` class="rank-${place}"` : ''}>${place?.toLocaleString() ?? none}</td>
            <td>${playerLabel(user.id, user.name, memberIds, name)}</td>
            <td>${user.guild ? escapeHtml(user.guild) : none}</td>
            <td>${copyable(String(user.id), 'Copy user ID')}</td>
            <td>${user.level}</td>
            <td>${user.xp.toLocaleString()}</td>
            <td>${user.colors?.toLocaleString() ?? none}</td>
            <td>${joinedCell(user.joined) || none}</td>
            <td>${copyable(user.discord, 'Copy Discord name')}</td>
            <td>${link(user.x, xUrl(user.x))}</td>
            <td>${link(user.reddit, redditUrl(user.reddit))}</td>
        </tr>
    `;
}

// The join date, with the time since then below it (same duration rules as the
// GeoPixels profile card)
function joinedCell(joined) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(joined || '');
    if (!match) return '';
    const from = new Date(+match[1], +match[2] - 1, +match[3]);
    const now = new Date();
    let months = (now.getFullYear() - from.getFullYear()) * 12 + now.getMonth() - from.getMonth();
    if (now.getDate() < from.getDate()) months--;
    const early = match[0] <= GEOPIXELS_TRACKING_START;
    let text;
    if (months < 1) {
        const days = Math.max(0, Math.floor((now - from) / 86400000));
        text = `${days} day${days === 1 ? '' : 's'}`;
    } else {
        const years = Math.floor(months / 12);
        text = [years && `${years} yr`, months % 12 && `${months % 12} mo`].filter(Boolean).join(', ');
    }
    const date = from.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const plus = early ? '+' : '';
    return `<span${early ? ` title="Joined ${date} or earlier"` : ''}>${date}${plus}</span> <span class="joined-ago">${text}${plus}</span>`;
}

// Socials are free text; only values that look like a real handle become links
function xUrl(value) {
    const handle = String(value || '').trim()
        .replace(/^(https?:\/\/)?(www\.)?(x|twitter)\.com\//i, '').replace(/^@/, '');
    return /^[A-Za-z0-9_]{1,15}$/.test(handle) ? `https://x.com/${handle}` : null;
}

function redditUrl(value) {
    const path = String(value || '').trim()
        .replace(/^(https?:\/\/)?(www\.)?reddit\.com/i, '').replace(/^\//, '');
    const match = path.match(/^(r|u|user)\/([A-Za-z0-9_-]{2,30})\/?$/i) || path.match(/^()([A-Za-z0-9_-]{2,30})$/);
    if (!match) return null;
    return `https://www.reddit.com/${match[1].toLowerCase() === 'r' ? 'r' : 'user'}/${match[2]}`;
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    loadData();
});
