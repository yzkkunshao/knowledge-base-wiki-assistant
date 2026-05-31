import React, { useEffect, useRef, useState, useId } from 'react';
import mermaid from 'mermaid';

// 全局初始化 mermaid（仅执行一次）
let initialized = false;
function initMermaid() {
  if (initialized) return;
  mermaid.initialize({
    startOnLoad: false,
    theme: 'default',
    securityLevel: 'loose',
    logLevel: 'error',
    flowchart: { useMaxWidth: true, htmlLabels: true },
    sequence: { useMaxWidth: true },
  });
  initialized = true;
}

interface MermaidBlockProps {
  code: string;
}

const MermaidBlock: React.FC<MermaidBlockProps> = ({ code }) => {
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // useId 保证每个实例有唯一 id，避免 mermaid render id 冲突
  const reactId = useId();
  const mermaidId = useRef(`mermaid-${reactId.replace(/:/g, '')}`);

  useEffect(() => {
    initMermaid();

    if (!code.trim()) return;

    let cancelled = false;

    const renderDiagram = async () => {
      try {
        const { svg: renderedSvg } = await mermaid.render(mermaidId.current, code);
        if (!cancelled) {
          setSvg(renderedSvg);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '图表渲染失败');
          setSvg('');
        }
      }
    };

    renderDiagram();

    return () => {
      cancelled = true;
    };
  }, [code]);

  if (error) {
    return (
      <div style={{
        padding: 16,
        border: '1px solid #ff4d4f',
        borderRadius: 8,
        margin: '8px 0',
        background: '#fff2f0',
      }}>
        <div style={{ color: '#ff4d4f', fontWeight: 600, marginBottom: 8 }}>
          Mermaid 图表渲染失败
        </div>
        <pre style={{ fontSize: 12, color: '#666', whiteSpace: 'pre-wrap', margin: 0 }}>
          {error}
        </pre>
        <details style={{ marginTop: 8 }}>
          <summary style={{ cursor: 'pointer', fontSize: 12, color: '#999' }}>
            查看原始代码
          </summary>
          <pre style={{ fontSize: 12, marginTop: 4, whiteSpace: 'pre-wrap' }}>
            {code}
          </pre>
        </details>
      </div>
    );
  }

  if (!svg) {
    return (
      <div style={{
        padding: 16,
        textAlign: 'center',
        color: '#999',
        fontSize: 13,
      }}>
        图表加载中...
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{
        margin: '12px 0',
        padding: 16,
        background: '#fafafa',
        borderRadius: 8,
        overflow: 'auto',
        textAlign: 'center',
      }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
};

export default React.memo(MermaidBlock);
