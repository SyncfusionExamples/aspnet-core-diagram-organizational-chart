/* Post-Sales organization chart: node template, layout hooks and view controls. */

var CARD_WIDTH = 268;
var CARD_HEIGHT = 104;
var FONT = '"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';

var INK = '#1f2a37';
var MUTED = '#5b6676';
var BORDER = '#dce3ea';

var STATUS_TAGS = [
    { test: /resigned/i, label: 'Resigned', color: '#b42318', fill: '#fee4e2', stroke: '#fbcac5' },
    { test: /on hold/i, label: 'On hold', color: '#475467', fill: '#eef1f4', stroke: '#d5dbe1' },
    { test: /engagement ends/i, label: 'Engagement ending', color: '#9a3412', fill: '#fff1e6', stroke: '#fed7b5' },
    { test: /need to confirm/i, label: 'To be confirmed', color: '#1d4ed8', fill: '#e8efff', stroke: '#c7d7fe' },
    { test: /\bTBH\b/, label: 'To be hired', color: '#8a5a00', fill: '#fff6db', stroke: '#f6dc94' }
];

// Display-only clean-up of the spelling variants used for the same city in the data.
var LOCATION_NAMES = {
    'hyd': 'Hyderabad', 'hydrabad': 'Hyderabad', 'bangalore': 'Bengaluru',
    'bhubneshwar': 'Bhubaneswar', 'bhubaneshware': 'Bhubaneswar'
};

// Location pin (Fluent-style), drawn as a path inside the card.
var PIN_PATH = 'M5 0C2.24 0 0 2.2 0 4.92 0 8.6 5 13 5 13s5-4.4 5-8.08C10 2.2 7.76 0 5 0zm0 6.8a1.9 1.9 0 1 1 0-3.8 1.9 1.9 0 0 1 0 3.8z';
// People icon for report counts.
var PEOPLE_PATH = 'M4.5 6a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm5.5 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM0 11c0-2.2 2-3.6 4.5-3.6S9 8.8 9 11v1H0zm9.6 1v-1c0-1.1-.4-2.1-1.1-2.8.5-.2 1-.3 1.5-.3 2.1 0 4 1.2 4 3.1v1z';

function getDisplayText(text) {
    var displayText = (text || '').trim()
        .replace('Field Management Services', 'Field Mgmt Services')
        .replace('Core Technology Team', 'Core Tech Team')
        .replace('Network and Security Admin', 'Network/Sec Admin')
        .replace(/\s+/g, ' ');

    return displayText;
}

// Splits "Req: L2 | Mumbai" style designations into a readable role line and a location.
// Display only: the underlying data is not changed.
function describeEmployee(employee) {
    var parts = (employee.Designation || '').split('|').map(function (part) { return part.trim(); }).filter(Boolean);
    var role = [], location = '', previousWasRequirement = false;
    parts.forEach(function (part) {
        var req = /^Req:\s*(.+)$/i.exec(part);
        var loc = /^Location:\s*(.+)$/i.exec(part);
        if (req) {
            role.push('Required level ' + req[1]);
        } else if (loc) {
            location = loc[1];
        } else if (previousWasRequirement) {
            location = part;          // "Req: L2 | Mumbai"
        } else {
            role.push(part);
        }
        previousWasRequirement = !!req;
    });
    location = LOCATION_NAMES[location.toLowerCase()] || location;
    var status = null;
    var text = (employee.Name || '') + ' ' + (employee.Designation || '');
    for (var i = 0; i < STATUS_TAGS.length; i++) {
        if (STATUS_TAGS[i].test.test(text)) { status = STATUS_TAGS[i]; break; }
    }
    return { role: getDisplayText(role.join(', ')), location: location, status: status };
}

var measureContext = null;
function measure(text, font) {
    if (!measureContext) { measureContext = document.createElement('canvas').getContext('2d'); }
    measureContext.font = font;
    return measureContext.measureText(text).width;
}

function countLines(text, font, maxWidth) {
    var lines = 1, line = '';
    String(text).split(/\s+/).forEach(function (word) {
        var candidate = line ? line + ' ' + word : word;
        if (line && measure(candidate, font) > maxWidth) {
            lines++;
            line = word;
        } else {
            line = candidate;
        }
    });
    return lines;
}

function tint(hex, amount) {
    var n = parseInt((hex || '#526b7a').slice(1), 16);
    var mix = function (c) { return Math.round(c + (255 - c) * amount); };
    var r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

// ---------- diagram callbacks ----------

function getDiagram() {
    return document.getElementById('diagram').ej2_instances[0];
}

function diagramCreated() {
    var diagram = getDiagram();
    diagram.tool = ej.diagrams.DiagramTools.ZoomPan;
    diagram.dataBind();
    window.setTimeout(function () {
        showChartTop(diagram);
        initChartToolbar(diagram);
    }, 500);
}

// Centers the root card near the top of the canvas (the original starting view).
function showChartTop(diagram) {
    var root = diagram.nodes.find(function (node) {
        return node.data && !node.data.ReportingPerson;
    });
    if (!root) {
        throw new Error('The organization chart root node could not be located.');
    }

    var rootBounds = root.wrapper.bounds;
    var zoom = diagram.scrollSettings.currentZoom || 1;
    var targetCenterY = 72 + (rootBounds.height * zoom) / 2;
    diagram.bringToCenter({
        x: rootBounds.x,
        y: rootBounds.y +
            (diagram.scrollSettings.viewPortHeight / 2 - targetCenterY) / zoom,
        width: rootBounds.width,
        height: rootBounds.height
    });
}

function getLayoutInfo(node, tree) {
    if (!tree.hasSubTree) {
        tree.orientation = 'Vertical';
        tree.type = 'Alternate';
    }
}

function getNodeDefaults(node) {
    node.width = CARD_WIDTH;
    node.height = CARD_HEIGHT;
    node.shape = { type: 'Basic', shape: 'Rectangle', cornerRadius: 12 };
    node.style = {
        fill: 'transparent',
        strokeColor: 'transparent',
        strokeWidth: 0
    };
    node.constraints = ej.diagrams.NodeConstraints.Default |
        ej.diagrams.NodeConstraints.Expandable;
    node.isExpanded = true;
    var icon = {
        width: 18,
        height: 18,
        fill: '#ffffff',
        borderColor: '#b9c5d0',
        borderWidth: 1,
        iconColor: '#33475b',
        cornerRadius: 9,
        offset: { x: 0.5, y: 1 }
    };
    node.expandIcon = Object.assign({ shape: 'Minus' }, icon);
    node.collapseIcon = Object.assign({ shape: 'Plus' }, icon);

    return node;
}

function getConnectorDefaults(connector) {
    connector.targetDecorator = { shape: 'None' };
    connector.type = 'Orthogonal';
    connector.cornerRadius = 8;
    connector.style = {
        strokeColor: '#b4c1cd',
        strokeWidth: 1.25
    };

    return connector;
}

// ---------- node template ----------

function rect(id, x, y, width, height, radius, style) {
    var element = new ej.diagrams.DiagramElement();
    element.id = id;
    element.width = width;
    element.height = height;
    element.cornerRadius = radius;
    element.margin = { left: x, top: y, right: 0, bottom: 0 };
    element.horizontalAlignment = 'Left';
    element.verticalAlignment = 'Top';
    element.style = Object.assign({ strokeWidth: 0, strokeColor: 'transparent', opacity: 1 }, style);
    return element;
}

function text(id, content, x, y, width, height, style) {
    var element = new ej.diagrams.TextElement();
    element.id = id;
    element.content = content;
    element.width = width;
    element.height = height;
    element.margin = { left: x, top: y, right: 0, bottom: 0 };
    element.horizontalAlignment = 'Left';
    element.verticalAlignment = 'Top';
    element.style = Object.assign({
        fontFamily: FONT,
        fill: 'transparent',
        strokeColor: 'transparent',
        strokeWidth: 0,
        textAlign: 'Left',
        textWrapping: 'NoWrap',
        textOverflow: 'Ellipsis',
        opacity: 1
    }, style);
    return element;
}

function icon(id, data, x, y, width, height, color) {
    var element = new ej.diagrams.PathElement();
    element.id = id;
    element.data = data;
    element.width = width;
    element.height = height;
    element.margin = { left: x, top: y, right: 0, bottom: 0 };
    element.horizontalAlignment = 'Left';
    element.verticalAlignment = 'Top';
    element.style = { fill: color, strokeColor: 'transparent', strokeWidth: 0, opacity: 1 };
    return element;
}

function setNodeTemplate(node) {
    var employee = node.data;
    var id = node.id;
    var accent = employee.AccentColor || '#526b7a';
    var info = describeEmployee(employee);

    var card = new ej.diagrams.Canvas();
    card.id = id + '_card';
    card.width = CARD_WIDTH;
    card.height = CARD_HEIGHT;
    card.style = { fill: 'transparent', strokeColor: 'transparent', strokeWidth: 0 };

    var children = [
        // Two soft layers give the card a subtle elevation.
        rect(id + '_shadow1', 0, 3, CARD_WIDTH, CARD_HEIGHT, 12, { fill: '#0f2236', opacity: 0.05 }),
        rect(id + '_shadow2', 0, 1, CARD_WIDTH, CARD_HEIGHT, 12, { fill: '#0f2236', opacity: 0.05 }),
        rect(id + '_surface', 0, 0, CARD_WIDTH, CARD_HEIGHT, 12, { fill: '#ffffff', strokeColor: BORDER, strokeWidth: 1 }),
        // Department colour runs along the card's top edge.
        rect(id + '_accent', 14, 0, CARD_WIDTH - 28, 3, 1.5, { fill: accent })
    ];

    // Avatar with a ring in the department colour.
    var avatarSize = 52;
    var avatarX = 16;
    var avatarY = (CARD_HEIGHT - avatarSize) / 2 - 2;
    children.push(rect(id + '_ring', avatarX - 3, avatarY - 3, avatarSize + 6, avatarSize + 6, (avatarSize + 6) / 2,
        { fill: '#ffffff', strokeColor: accent, strokeWidth: 2 }));
    var image = new ej.diagrams.ImageElement();
    image.id = id + '_pic';
    image.source = employee.Image;
    image.width = avatarSize;
    image.height = avatarSize;
    image.margin = { left: avatarX, top: avatarY, right: 0, bottom: 0 };
    image.horizontalAlignment = 'Left';
    image.verticalAlignment = 'Top';
    image.style.strokeColor = 'transparent';
    image.style.fill = 'transparent';
    children.push(image);

    // Text column.
    var textX = avatarX + avatarSize + 16;
    var textWidth = CARD_WIDTH - textX - 14;
    var name = getDisplayText(employee.Name);
    var nameLines = Math.min(2, countLines(name, '600 13px ' + FONT, textWidth - 2));
    var roleLines = info.role ? (nameLines === 1 ? Math.min(2, countLines(info.role, '11px ' + FONT, textWidth - 2)) : 1) : 0;
    var blockHeight = nameLines * 17 + (roleLines ? 3 + roleLines * 15 : 0);
    var footerY = CARD_HEIGHT - 27;
    var top = Math.max(14, (footerY - 6 - blockHeight) / 2 + 4);

    children.push(text(id + '_name', name, textX, top, textWidth, nameLines * 17, {
        color: INK, bold: true, fontSize: 13, textWrapping: nameLines > 1 ? 'WrapWithOverflow' : 'NoWrap'
    }));
    if (roleLines) {
        children.push(text(id + '_designation', info.role, textX, top + nameLines * 17 + 3, textWidth, roleLines * 15, {
            color: MUTED, fontSize: 11, textWrapping: roleLines > 1 ? 'WrapWithOverflow' : 'NoWrap'
        }));
    }

    // Footer: department on the left, location or team size on the right.
    children.push(rect(id + '_divider', textX, footerY - 6, textWidth, 1, 0, { fill: '#edf1f5' }));
    var reports = employee.ReportCount || 0;
    // Report count only when the designation line does not already state it.
    var showReports = reports && !/direct report/i.test(employee.Designation || '');
    var metaText = info.location || (showReports ? reports + (reports === 1 ? ' report' : ' reports') : '');
    var metaWidth = metaText ? Math.ceil(measure(metaText, '10.5px ' + FONT)) + 2 : 0;
    var metaX = textX + textWidth - metaWidth;
    if (metaText) {
        var glyph = info.location ? PIN_PATH : PEOPLE_PATH;
        var glyphWidth = info.location ? 9 : 13;
        children.push(icon(id + '_metaIcon', glyph, metaX - glyphWidth - 4, footerY + 1, glyphWidth, 11, '#8592a1'));
        children.push(text(id + '_meta', metaText, metaX, footerY, metaWidth, 14, { color: MUTED, fontSize: 10.5 }));
    }
    var departmentRoom = (metaText ? metaX - 22 : textX + textWidth) - (textX + 11);
    children.push(rect(id + '_deptDot', textX, footerY + 4, 6, 6, 3, { fill: accent }));
    children.push(text(id + '_department', getDisplayText(employee.Department), textX + 11, footerY, departmentRoom, 14, {
        color: MUTED, fontSize: 10.5
    }));

    // Status tag hangs on the card's top edge so it never competes with the name.
    if (info.status) {
        var tagWidth = Math.ceil(measure(info.status.label, '600 10px ' + FONT)) + 18;
        var tagX = CARD_WIDTH - tagWidth - 14;
        children.push(rect(id + '_tag', tagX, -9, tagWidth, 18, 9,
            { fill: info.status.fill, strokeColor: info.status.stroke, strokeWidth: 1 }));
        children.push(text(id + '_tagText', info.status.label, tagX, -9, tagWidth, 18, {
            color: info.status.color, bold: true, fontSize: 10, textAlign: 'Center'
        }));
    }

    card.children = children;

    // Hover card with the complete, untruncated details.
    node.constraints = node.constraints | ej.diagrams.NodeConstraints.Tooltip;
    node.tooltip = {
        content: buildTooltip(employee, info),
        position: 'BottomCenter',
        relativeMode: 'Object',
        animation: { open: { effect: 'FadeIn', duration: 120 }, close: { effect: 'FadeOut', duration: 80 } }
    };
    return card;
}

function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}

function buildTooltip(employee, info) {
    var rows = [];
    function row(label, value) {
        if (value) { rows.push('<dt>' + label + '</dt><dd>' + escapeHtml(value) + '</dd>'); }
    }
    row('Role', info.role);
    row('Department', employee.Department);
    row('Location', info.location);
    if (employee.ReportCount) { row('Direct reports', String(employee.ReportCount)); }
    return '<div class="org-tip">' +
        '<p class="org-tip-name">' + escapeHtml(employee.Name) + '</p>' +
        (info.status ? '<span class="org-tag" style="color:' + info.status.color + ';background:' + info.status.fill +
            ';border-color:' + info.status.stroke + '">' + info.status.label + '</span>' : '') +
        '<dl>' + rows.join('') + '</dl></div>';
}

// ---------- view toolbar ----------

function initChartToolbar(diagram) {
    var toolbar = document.getElementById('org-chart-toolbar');
    if (!toolbar || toolbar.dataset.ready) { return; }
    toolbar.dataset.ready = 'true';
    var zoomLabel = toolbar.querySelector('[data-zoom-level]');
    var minZoom = diagram.scrollSettings.minZoom || 0.2;
    var maxZoom = diagram.scrollSettings.maxZoom || 2;

    function updateLabel() {
        if (zoomLabel) {
            zoomLabel.textContent = Math.round((diagram.scrollSettings.currentZoom || 1) * 100) + '%';
        }
    }

    function zoomTo(target) {
        var current = diagram.scrollSettings.currentZoom || 1;
        target = Math.max(minZoom, Math.min(maxZoom, target));
        var center = {
            x: diagram.scrollSettings.viewPortWidth / 2,
            y: diagram.scrollSettings.viewPortHeight / 2
        };
        diagram.zoom(target / current, center);
        updateLabel();
    }

    function fitAll() {
        var bounds = diagram.getDiagramBounds();
        var width = diagram.scrollSettings.viewPortWidth - 48;
        var height = diagram.scrollSettings.viewPortHeight - 48;
        var target = Math.min(width / bounds.width, height / bounds.height, 1);
        zoomTo(target);
        diagram.bringToCenter(bounds);
        updateLabel();
    }

    var actions = {
        'zoom-in': function () { zoomTo((diagram.scrollSettings.currentZoom || 1) * 1.2); },
        'zoom-out': function () { zoomTo((diagram.scrollSettings.currentZoom || 1) / 1.2); },
        'fit': fitAll,
        'reset': function () { zoomTo(1); showChartTop(diagram); updateLabel(); }
    };
    toolbar.addEventListener('click', function (event) {
        var button = event.target.closest('button[data-action]');
        if (button && actions[button.dataset.action]) {
            actions[button.dataset.action]();
        }
    });
    diagram.scrollChange = updateLabel;
    updateLabel();
}
