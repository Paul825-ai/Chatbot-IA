import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackTitle,
  groupConversationsByDate,
  parseSseBuffer,
  validateAttachmentFile,
} from './chatHelpers';
import { parseInlineTokens, parseMarkdownBlocks, sanitizeUrl } from './markdown';

test('buildFallbackTitle trims and truncates long prompts cleanly', () => {
  assert.equal(buildFallbackTitle('  Bonjour   le monde  '), 'Bonjour le monde');
  const long = buildFallbackTitle('A'.repeat(120));
  assert.equal(long.length, 52);
  assert.ok(long.endsWith('…'));
});

test('validateAttachmentFile enforces count, size, and allowed MIME/extensions', () => {
  assert.deepEqual(
    validateAttachmentFile({ name: 'rapport.pdf', size: 1024, type: 'application/pdf' }, 0, 2),
    { valid: true, kind: 'pdf' }
  );
  assert.deepEqual(
    validateAttachmentFile({ name: 'notes.docx', size: 500, type: '' }, 0, 2),
    { valid: true, kind: 'document' }
  );
  assert.equal(
    validateAttachmentFile({ name: 'script.exe', size: 100, type: 'application/octet-stream' }, 0, 2).valid,
    false
  );
  assert.equal(
    validateAttachmentFile({ name: 'trop.png', size: 12 * 1024 * 1024, type: 'image/png' }, 0, 2).valid,
    false
  );
  assert.equal(
    validateAttachmentFile({ name: 'extra.txt', size: 10, type: 'text/plain' }, 2, 2).valid,
    false
  );
});

test('parseSseBuffer decodes complete events and preserves partial trailing chunk', () => {
  const input =
    'data: {"type":"delta","text":"Bon"}\n\n' +
    'data: {"type":"delta","text":"jour"}\n\n' +
    'data: {"type":"done"';
  const result = parseSseBuffer(input);
  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].text, 'Bon');
  assert.equal(result.events[1].text, 'jour');
  assert.equal(result.remainder, 'data: {"type":"done"');
});

test('groupConversationsByDate places pinned first and groups recent items', () => {
  const now = new Date('2026-12-27T15:00:00Z').getTime();
  const grouped = groupConversationsByDate(
    [
      {
        id: 'c1',
        title: 'Pinned',
        modelId: 'gemini-helium',
        useWebSearch: false,
        language: 'Français',
        messageCount: 2,
        pinned: true,
        createdAt: now - 10_000_000,
        updatedAt: now - 10_000_000,
      },
      {
        id: 'c2',
        title: 'Today',
        modelId: 'gemini-helium',
        useWebSearch: false,
        language: 'Français',
        messageCount: 1,
        pinned: false,
        createdAt: now - 1000,
        updatedAt: now - 1000,
      },
    ],
    now
  );
  assert.equal(grouped[0].label, 'Épinglées');
  assert.equal(grouped[1].label, "Aujourd'hui");
});

test('markdown parser handles code blocks, tables, and sanitizes dangerous URLs', () => {
  assert.equal(sanitizeUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeUrl('data:text/html,<script>x</script>'), null);
  assert.equal(sanitizeUrl('https://example.com/doc'), 'https://example.com/doc');

  const blocks = parseMarkdownBlocks(
    '# Titre\n\nParagraphe\n\n```ts\nconst x = 1;\n```\n\n| A | B |\n|---|---|\n| 1 | 2 |'
  );
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'code');
  assert.equal(blocks[3].type, 'table');

  const inline = parseInlineTokens('Voir [ici](javascript:alert(1)) et **gras**');
  assert.equal(inline.some((t) => t.type === 'link'), false);
  assert.equal(inline.some((t) => t.type === 'bold' && t.value === 'gras'), true);
});
