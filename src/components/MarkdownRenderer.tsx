import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { parseInlineTokens, parseMarkdownBlocks, type InlineToken } from '../utils/markdown';

interface MarkdownRendererProps {
  content: string;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  return (
    <div className="my-4 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800">
        <span className="text-xs font-mono text-slate-400 lowercase">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copier le bloc de code"
          className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white transition-colors px-2 py-1 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span>Copié</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copier</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[13px] leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(tokens: InlineToken[]): ReactNode[] {
  return tokens.map((token, idx) => {
    switch (token.type) {
      case 'bold':
        return (
          <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-50">
            {token.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={idx} className="italic">
            {token.value}
          </em>
        );
      case 'code':
        return (
          <code
            key={idx}
            className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[13px]"
          >
            {token.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={idx}
            href={token.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 dark:text-blue-400 underline underline-offset-2 decoration-blue-600/40 hover:decoration-blue-600 transition-colors break-words"
          >
            {token.label}
          </a>
        );
      default:
        return <span key={idx}>{token.value}</span>;
    }
  });
}

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="space-y-3 text-[15px] leading-[1.68] text-slate-800 dark:text-slate-200 break-words">
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'heading': {
            const inner = renderInline(parseInlineTokens(block.text));
            if (block.level === 1) {
              return (
                <h1
                  key={index}
                  className="text-xl font-semibold text-slate-900 dark:text-slate-50 pt-3 pb-1 font-display"
                >
                  {inner}
                </h1>
              );
            }
            if (block.level === 2) {
              return (
                <h2
                  key={index}
                  className="text-lg font-semibold text-slate-900 dark:text-slate-50 pt-2.5 pb-0.5 font-display"
                >
                  {inner}
                </h2>
              );
            }
            return (
              <h3
                key={index}
                className="text-base font-semibold text-slate-900 dark:text-slate-50 pt-2 font-display"
              >
                {inner}
              </h3>
            );
          }

          case 'code':
            return <CodeBlock key={index} language={block.language} code={block.code} />;

          case 'blockquote':
            return (
              <blockquote
                key={index}
                className="my-3 px-4 py-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-sm leading-relaxed"
              >
                {block.lines.map((line, i) => (
                  <p key={i}>{renderInline(parseInlineTokens(line))}</p>
                ))}
              </blockquote>
            );

          case 'ul':
            return (
              <ul key={index} className="list-disc pl-6 space-y-1.5 my-2">
                {block.items.map((item, i) => (
                  <li key={i} className="pl-1">
                    {renderInline(parseInlineTokens(item))}
                  </li>
                ))}
              </ul>
            );

          case 'ol':
            return (
              <ol key={index} className="list-decimal pl-6 space-y-1.5 my-2">
                {block.items.map((item, i) => (
                  <li key={i} className="pl-1">
                    {renderInline(parseInlineTokens(item))}
                  </li>
                ))}
              </ol>
            );

          case 'table':
            return (
              <div
                key={index}
                className="my-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800"
              >
                <table className="w-full text-sm border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      {block.headers.map((header, i) => (
                        <th
                          key={i}
                          className="text-left px-3.5 py-2.5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap"
                        >
                          {renderInline(parseInlineTokens(header))}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {block.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="bg-white dark:bg-slate-950 hover:bg-slate-50/70 dark:hover:bg-slate-900/50 transition-colors"
                      >
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-3.5 py-2.5 text-slate-700 dark:text-slate-300 tabular-nums"
                          >
                            {renderInline(parseInlineTokens(cell))}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'hr':
            return (
              <hr
                key={index}
                className="my-4 border-t border-slate-200 dark:border-slate-800"
              />
            );

          case 'paragraph':
          default:
            return (
              <p key={index} className="whitespace-pre-wrap">
                {renderInline(parseInlineTokens(block.text))}
              </p>
            );
        }
      })}
    </div>
  );
}
