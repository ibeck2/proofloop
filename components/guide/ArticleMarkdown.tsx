import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const components: Components = {
  h1: ({ children }) => (
    <h1 className="font-mincho text-2xl md:text-3xl font-bold text-ink mt-8 mb-4">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="font-mincho text-xl md:text-2xl font-bold text-ink mt-8 mb-3">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-lg font-bold text-ink mt-6 mb-2">{children}</h3>
  ),
  p: ({ children }) => <p className="text-graphite leading-relaxed mb-4">{children}</p>,
  a: ({ href, children }) => (
    <a
      href={href}
      className="text-ink underline hover:opacity-80"
      target={href?.startsWith("http") ? "_blank" : undefined}
      rel={href?.startsWith("http") ? "noopener noreferrer" : undefined}
    >
      {children}
    </a>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-6 text-graphite leading-relaxed mb-4 flex flex-col gap-1">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-6 text-graphite leading-relaxed mb-4 flex flex-col gap-1">{children}</ol>
  ),
  li: ({ children }) => <li>{children}</li>,
  strong: ({ children }) => <strong className="text-ink font-bold">{children}</strong>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-ink bg-mist pl-4 py-2 my-4 text-graphite">{children}</blockquote>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto mb-4">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="py-2 px-3 border-b border-rule text-left font-bold text-ink">{children}</th>
  ),
  td: ({ children }) => <td className="py-2 px-3 border-b border-rule text-graphite">{children}</td>,
};

export function ArticleMarkdown({ source }: { source: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {source}
    </ReactMarkdown>
  );
}
