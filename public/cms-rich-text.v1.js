const prefix = '<!--pm-rich-v1-->';
const tags = new Set(['p', 'strong', 'em', 'u', 's', 'br', 'ul', 'ol', 'li']);
const aliases = { b: 'strong', i: 'em', div: 'p', strike: 's' };
const escape = value => value.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]);

export const isRichText = value => value.startsWith(prefix);

// Parse the small formatting vocabulary only. Never copy attributes or raw markup.
function sanitize(html, inline = false) {
  const open = [];
  let result = '';
  for (const part of html.match(/<[^<>]*>|[^<]+|</g) ?? []) {
    if (part[0] !== '<' || part === '<') {
      result += escape(part).replace(/&amp;(amp|lt|gt|quot|nbsp|#39);/g, '&$1;');
      continue;
    }
    const match = /^<(\/?)([a-z]+)(?:\s[^<>]*?)?\s*\/?>$/i.exec(part);
    if (!match) continue;
    const original = match[2].toLowerCase();
    const tag = Object.hasOwn(aliases, original) ? aliases[original] : original;
    if (!tags.has(tag)) continue;
    if (inline && ['p', 'ul', 'ol', 'li'].includes(tag)) {
      if (match[1] && (tag === 'p' || tag === 'li')) result += '<br>';
      continue;
    }
    if (tag === 'br') {
      if (!match[1]) result += '<br>';
    } else if (!match[1]) {
      open.push(tag);
      result += '<' + tag + '>';
    } else if (open.at(-1) === tag) {
      open.pop();
      result += '</' + tag + '>';
    }
  }
  return result + open.reverse().map(tag => '</' + tag + '>').join('');
}

export function richTextMarkup(value, inline = false) {
  return isRichText(value) ? sanitize(value.slice(prefix.length), inline) : escape(value);
}

const formats = [
  ['bold', 'Negrita', 'B'], ['italic', 'Cursiva', 'I'], ['underline', 'Subrayado', 'U'],
  ['insertUnorderedList', 'Lista con viñetas', '• Lista'], ['insertOrderedList', 'Lista numerada', '1. Lista'],
];

export function createRichTextEditor(id, label, value, onChange) {
  const root = document.createElement('div');
  root.className = 'pm-rich-editor';
  const toolbar = document.createElement('div');
  toolbar.className = 'pm-rich-toolbar';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', 'Formato de texto');
  const input = document.createElement('div');
  input.className = 'pm-rich-input';
  input.id = id;
  input.contentEditable = 'true';
  input.setAttribute('role', 'textbox');
  input.setAttribute('aria-label', label);
  input.setAttribute('aria-multiline', 'true');
  const status = document.createElement('small');
  status.setAttribute('role', 'status');
  const buttons = [];
  let savedRange;
  let accepted;
  function setValue(next) {
    if (next === accepted) return;
    accepted = next;
    savedRange = undefined;
    if (isRichText(next)) input.innerHTML = richTextMarkup(next);
    else input.textContent = next;
  }
  function remember() {
    const selection = document.getSelection();
    if (!selection?.rangeCount || !input.contains(selection.anchorNode) || !input.contains(selection.focusNode)) return;
    savedRange = selection.getRangeAt(0).cloneRange();
    for (const [command, button] of buttons) button.setAttribute('aria-pressed', String(document.queryCommandState(command)));
  }
  function changed() {
    remember();
    const html = sanitize(input.innerHTML);
    const next = input.textContent.trim() ? (html.includes('<') ? prefix + html : input.textContent) : '';
    if (next.length > 6000) {
      const previous = accepted;
      accepted = undefined;
      setValue(previous);
      status.textContent = 'El texto enriquecido admite hasta 6000 caracteres, incluido el formato.';
      return;
    }
    status.textContent = '';
    accepted = next;
    onChange(next);
  }
  for (const [command, name, glyph] of formats) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = glyph;
    button.title = name;
    button.setAttribute('aria-label', name);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => {
      input.focus();
      if (savedRange && input.contains(savedRange.startContainer) && input.contains(savedRange.endContainer)) {
        const selection = document.getSelection();
        selection.removeAllRanges();
        selection.addRange(savedRange);
      }
      document.execCommand('styleWithCSS', false, 'false');
      document.execCommand(command);
      changed();
    });
    toolbar.append(button);
    buttons.push([command, button]);
  }
  input.addEventListener('input', changed);
  input.addEventListener('keyup', remember);
  input.addEventListener('mouseup', remember);
  input.addEventListener('paste', event => {
    event.preventDefault();
    document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') || '');
  });
  input.addEventListener('drop', event => event.preventDefault());
  setValue(value);
  root.append(toolbar, input, status);
  return { element: root, setValue };
}
