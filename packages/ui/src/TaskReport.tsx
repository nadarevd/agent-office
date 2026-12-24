import React from "react";
import Markdown from "react-markdown";

export function TaskReport({ title, content }: { title: string; content: string }) {
  function download() {
    const url = URL.createObjectURL(new Blob([`# ${title}\n\n${content}\n`], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = (title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 70).replace(/-$/, "") || "office-report") + ".md";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="report-document">
      <div className="report-document-heading"><h2>{title}</h2><button type="button" onClick={download}>Download Markdown</button></div>
      <Markdown skipHtml components={{
        img: () => null,
        a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
      }}>{content}</Markdown>
    </div>
  );
}
