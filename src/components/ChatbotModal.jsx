import React, { useState, useRef, useEffect } from 'react';
import { useApi, askApi, jdMatchApi } from '../api';
import { profile as fallbackProfile } from '../data/profileData';
import { skills as fallbackSkills } from '../data/skillsData';
import { projects as fallbackProjects } from '../data/projectsData';

const SKILL_LABELS = { frontend: 'Frontend', backend: 'Backend & DB', ai: 'Generative AI', tools: 'Tools & Workflow', qa: 'Testing & QA' };
const MAX_QUESTION = 300;
const URL_RE = /(https?:\/\/[^\s)]*[^\s).,;!?])/g;

// Questions that go to the AI
const SUGGESTIONS = [
  'Which projects use Docker?',
  'Does she have RAG experience?',
  'Is she open to remote work?',
];
// Quick answers that are built locally from portfolio data (no AI call)
const QUICK_ACTIONS = [
  { label: 'Skills', cmd: 'skills' },
  { label: 'Projects', cmd: 'projects' },
  { label: 'Contact', cmd: 'contact' },
];

// Turns plain text into text + clickable links
const renderText = (text) =>
  text.split(URL_RE).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-info">
        {part}
      </a>
    ) : (
      part
    )
  );

const MIN_JD = 80;
const MAX_JD = 4000;
const FIT_COLORS = { Strong: 'success', Good: 'info', Partial: 'warning', Low: 'secondary' };

// Result card for the JD Match feature
const JdResult = ({ data }) => {
  const color = FIT_COLORS[data.fit] || 'secondary';
  const darkText = color === 'warning' || color === 'info' ? 'text-dark' : '';
  const heading = { fontSize: '13px', color: '#94a3b8' };
  return (
    <div
      className="align-self-start text-light"
      style={{
        maxWidth: '95%',
        background: 'rgba(148, 163, 184, 0.12)',
        borderRadius: '16px 16px 16px 4px',
        padding: '12px 14px',
        fontSize: '14px',
        lineHeight: 1.55,
        overflowWrap: 'anywhere',
      }}
    >
      <div className="d-flex align-items-center gap-2 mb-2">
        <span className="fw-semibold">Job fit</span>
        {data.fit && <span className={`badge rounded-pill bg-${color} ${darkText}`}>{data.fit}</span>}
      </div>
      {data.summary && <div className="mb-2">{data.summary}</div>}

      {data.matches.length > 0 && (
        <>
          <div className="fw-semibold mt-2 mb-1" style={heading}>Where she matches</div>
          <ul className="ps-3 mb-2">
            {data.matches.map((m, i) => (
              <li key={i} className="mb-1">
                <span className="fw-medium">{m.requirement}</span>
                {m.evidence && <span style={{ color: '#94a3b8' }}> — {m.evidence}</span>}
              </li>
            ))}
          </ul>
        </>
      )}

      {data.gaps.length > 0 && (
        <>
          <div className="fw-semibold mt-2 mb-1" style={heading}>Gaps</div>
          <ul className="ps-3 mb-2">
            {data.gaps.map((g, i) => (
              <li key={i} className="mb-1">{g}</li>
            ))}
          </ul>
        </>
      )}

      {data.projects.length > 0 && (
        <>
          <div className="fw-semibold mt-2 mb-1" style={heading}>Relevant projects</div>
          <div>{data.projects.join(', ')}</div>
        </>
      )}
    </div>
  );
};

const ChatbotModal = () => {
  const profile = useApi('profile', fallbackProfile);
  const skills = useApi('skills', fallbackSkills);
  const projects = useApi('projects', fallbackProjects);
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [waking, setWaking] = useState(false);
  const [showChips, setShowChips] = useState(true);
  const [showTeaser, setShowTeaser] = useState(false);
  const [messages, setMessages] = useState([]); // { id, role: 'user' | 'bot' | 'error' | 'jd', text, data }
  const [jdMode, setJdMode] = useState(false);
  const [jdText, setJdText] = useState('');
  const inputRef = useRef(null);
  const bodyRef = useRef(null);
  const idRef = useRef(0);
  const chatRef = useRef([]); // last few Q&A messages, so follow-up questions work

  const nextId = () => {
    idRef.current += 1;
    return idRef.current;
  };

  // Small "ask me" bubble a few seconds after the page loads (once per browser tab session)
  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem('aiTeaserDismissed') === '1';
    } catch {
      /* storage not available */
    }
    if (dismissed) return;
    const show = setTimeout(() => setShowTeaser(true), 3000);
    const hide = setTimeout(() => setShowTeaser(false), 15000);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, []);

  const dismissTeaser = () => {
    setShowTeaser(false);
    try {
      sessionStorage.setItem('aiTeaserDismissed', '1');
    } catch {
      /* storage not available */
    }
  };

  const openChat = () => {
    setIsOpen(true);
    dismissTeaser();
  };

  // Lets other components (e.g. the Hero "Ask AI" button) open the chat:
  // window.dispatchEvent(new Event('open-ai-chat'))
  useEffect(() => {
    const open = () => openChat();
    window.addEventListener('open-ai-chat', open);
    return () => window.removeEventListener('open-ai-chat', open);
  }, []);

  // Esc closes the chat
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => e.key === 'Escape' && setIsOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && inputRef.current) inputRef.current.focus();
  }, [isOpen]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [messages, busy, waking, showChips, isOpen]);

  const addMessages = (...items) =>
    setMessages((m) => [...m, ...items.map((item) => ({ id: nextId(), ...item }))]);

  // Sends a question to the AI
  const sendQuestion = async (raw) => {
    const question = raw.trim();
    if (!question || busy) return;
    if (question.length > MAX_QUESTION) {
      addMessages({
        role: 'error',
        text: `Please keep your question under ${MAX_QUESTION} characters (you typed ${question.length}).`,
      });
      return;
    }

    setShowChips(false);
    setInput('');
    addMessages({ role: 'user', text: question });
    setBusy(true);
    setWaking(false);

    // If the free backend was asleep, tell the visitor why it is slow
    const wakeTimer = setTimeout(() => setWaking(true), 4000);

    try {
      const answer = await askApi(question, chatRef.current);
      chatRef.current = [
        ...chatRef.current,
        { role: 'user', content: question },
        { role: 'assistant', content: answer },
      ].slice(-6);
      addMessages({ role: 'bot', text: answer.replace(/\*\*/g, '') });
    } catch (err) {
      let message;
      if (err.status === 429) {
        message = 'Too many questions in a short time. Please wait a minute and try again.';
      } else if (err.status === 400) {
        message = err.message;
      } else if (err.status) {
        message = `The AI assistant is unavailable right now. You can email ${profile.email} instead.`;
      } else {
        message = `Could not reach the server. Please try again, or email ${profile.email}.`;
      }
      addMessages({ role: 'error', text: message });
    } finally {
      clearTimeout(wakeTimer);
      setBusy(false);
      setWaking(false);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  // Sends a pasted job description to the JD Match endpoint
  const runJdMatch = async () => {
    const jd = jdText.trim();
    if (busy || jd.length < MIN_JD) return;

    setShowChips(false);
    setJdMode(false);
    setJdText('');
    const preview = jd.length > 140 ? `${jd.slice(0, 140)}...` : jd;
    addMessages({ role: 'user', text: `Match this job description:\n${preview}` });
    setBusy(true);
    setWaking(false);

    const wakeTimer = setTimeout(() => setWaking(true), 4000);

    try {
      const result = await jdMatchApi(jd);
      if (!result.is_jd) {
        addMessages({
          role: 'bot',
          text: 'That does not look like a job description. Paste the full text of the role (responsibilities and requirements) and try again.',
        });
      } else {
        addMessages({ role: 'jd', data: result });
      }
    } catch (err) {
      let message;
      if (err.status === 429) {
        message = 'Too many requests in a short time. Please wait a minute and try again.';
      } else if (err.status === 400) {
        message = err.message;
      } else if (err.status) {
        message = `The AI assistant is unavailable right now. You can email ${profile.email} instead.`;
      } else {
        message = `Could not reach the server. Please try again, or email ${profile.email}.`;
      }
      addMessages({ role: 'error', text: message });
    } finally {
      clearTimeout(wakeTimer);
      setBusy(false);
      setWaking(false);
    }
  };

  // Answers built from portfolio data, no AI call
  const localAnswer = (cmd) => {
    switch (cmd) {
      case 'help':
        return 'Ask me anything about my skills, projects or experience, for example "Which projects use Docker?".\n\nQuick answers: skills, projects, contact, bio.\nType "clear" to start a new chat.';
      case 'bio':
        return profile.bio;
      case 'skills':
      case 'stack': {
        const lines = Object.keys(SKILL_LABELS)
          .map((key) => ({ key, list: skills.filter((item) => item.category === key) }))
          .filter((group) => group.list.length > 0)
          .map((group) => `• ${SKILL_LABELS[group.key]}: ${group.list.map((item) => item.name).join(', ')}`);
        return `Technical stack:\n${lines.join('\n')}`;
      }
      case 'projects':
        return projects.map((project, i) => `${i + 1}. ${project.title}`).join('\n');
      case 'contact':
        return `Email: ${profile.email}\nGitHub: ${profile.githubUrl.replace(/^https?:\/\//, '')}\nLinkedIn: ${profile.linkedinUrl.replace(/^https?:\/\/(www\.)?/, '')}`;
      default:
        return null;
    }
  };

  const clearChat = () => {
    if (busy) return;
    setMessages([]);
    chatRef.current = [];
    setShowChips(true);
    setInput('');
    setJdMode(false);
    setJdText('');
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const runQuickAction = (action) => {
    if (busy) return;
    setShowChips(false);
    addMessages({ role: 'user', text: action.label }, { role: 'bot', text: localAnswer(action.cmd) });
  };

  const handleSubmit = () => {
    const raw = input.trim();
    if (!raw || busy) return;
    const cmd = raw.toLowerCase();

    if (cmd === 'clear') return clearChat();
    if (cmd === 'exit') {
      setInput('');
      return setIsOpen(false);
    }

    const local = localAnswer(cmd);
    if (local !== null) {
      setShowChips(false);
      setInput('');
      addMessages({ role: 'user', text: raw }, { role: 'bot', text: local });
      return;
    }

    // "ask what projects..." still works, the "ask" prefix is optional
    const question = cmd.startsWith('ask ') ? raw.slice(4) : raw;
    sendQuestion(question);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const bubbleBase = {
    maxWidth: '85%',
    padding: '9px 13px',
    fontSize: '14px',
    lineHeight: 1.55,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  };

  const firstName = (profile.displayName || 'Thilaga').split(' ')[0];

  return (
    <>
      <style>{`
        @keyframes aiPulse {
          0% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0.55); }
          70% { box-shadow: 0 0 0 14px rgba(59, 130, 246, 0); }
          100% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0); }
        }
        @keyframes aiPanelIn {
          from { opacity: 0; transform: translateY(14px) scale(0.98); }
          to { opacity: 1; transform: none; }
        }
        @keyframes aiDot {
          0%, 80%, 100% { opacity: 0.25; transform: translateY(0); }
          40% { opacity: 1; transform: translateY(-3px); }
        }
        .ai-fab { animation: aiPulse 2.2s infinite; }
        .ai-panel {
          position: fixed;
          right: 24px;
          bottom: 24px;
          z-index: 1060;
          width: 390px;
          height: min(580px, calc(100vh - 48px));
          display: flex;
          flex-direction: column;
          background: #0b1120;
          border: 1px solid rgba(148, 163, 184, 0.25);
          border-radius: 18px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
          overflow: hidden;
          animation: aiPanelIn 0.22s ease-out;
        }
        @media (max-width: 575.98px) {
          .ai-panel {
            top: 0;
            right: 0;
            bottom: 0;
            left: 0;
            width: auto;
            height: 100dvh;
            max-width: 100vw;
            border-radius: 0;
            border: 0;
          }
        }
        .ai-dot { width: 6px; height: 6px; border-radius: 50%; background: #94a3b8; display: inline-block; animation: aiDot 1.1s infinite; }
        .ai-dot:nth-child(2) { animation-delay: 0.15s; }
        .ai-dot:nth-child(3) { animation-delay: 0.3s; }
        .ai-input:focus { outline: none; border-color: #3b82f6 !important; }
        .ai-icon-btn { background: transparent; border: 0; color: #94a3b8; width: 32px; height: 32px; border-radius: 8px; }
        .ai-icon-btn:hover:not(:disabled) { background: rgba(148, 163, 184, 0.15); color: #fff; }
        .ai-icon-btn:focus-visible, .ai-send:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) {
          .ai-fab, .ai-panel, .ai-dot { animation: none; }
        }
      `}</style>

      {/* Floating "Ask AI" button + teaser (hidden while the chat is open) */}
      {!isOpen && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 1050,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '10px',
          }}
        >
          {showTeaser && (
            <div
              className="d-flex align-items-start gap-2 px-3 py-2 rounded-4 shadow-lg border border-secondary border-opacity-25"
              style={{ background: 'rgba(15, 23, 42, 0.97)', maxWidth: '230px' }}
            >
              <span
                role="button"
                onClick={openChat}
                className="text-light"
                style={{ cursor: 'pointer', fontSize: '13px', lineHeight: '1.4' }}
              >
                👋 Ask my AI anything about my skills and projects!
              </span>
              <button
                type="button"
                onClick={dismissTeaser}
                className="btn-close btn-close-white"
                style={{ fontSize: '9px' }}
                aria-label="Close"
              />
            </div>
          )}
          <button
            type="button"
            onClick={openChat}
            className="btn btn-primary ai-fab rounded-pill d-flex align-items-center gap-2 px-3 py-2 fw-medium shadow-lg"
            title="Ask AI about Thilaga"
          >
            <i className="bi bi-stars"></i>
            <span>Ask AI</span>
          </button>
        </div>
      )}

      {/* Chat panel */}
      {isOpen && (
        <div className="ai-panel" role="dialog" aria-label={`Chat with ${firstName}'s AI assistant`}>
          {/* Header */}
          <div
            className="d-flex align-items-center gap-3 px-3 py-3 flex-shrink-0"
            style={{ background: '#111a2e', borderBottom: '1px solid rgba(148, 163, 184, 0.2)' }}
          >
            <div
              className="d-flex align-items-center justify-content-center rounded-circle bg-primary text-white flex-shrink-0"
              style={{ width: '38px', height: '38px' }}
            >
              <i className="bi bi-stars"></i>
            </div>
            <div className="flex-grow-1" style={{ minWidth: 0 }}>
              <div className="text-white fw-semibold" style={{ fontSize: '15px', lineHeight: 1.2 }}>
                {firstName}'s AI assistant
              </div>
              <div className="d-flex align-items-center gap-1" style={{ fontSize: '12px', color: '#94a3b8' }}>
                <span className="rounded-circle bg-success d-inline-block" style={{ width: '7px', height: '7px' }} />
                Answers from her portfolio
              </div>
            </div>
            <button type="button" className="ai-icon-btn" onClick={clearChat} disabled={busy} title="New chat" aria-label="New chat">
              <i className="bi bi-arrow-counterclockwise"></i>
            </button>
            <button type="button" className="ai-icon-btn" onClick={() => setIsOpen(false)} title="Close" aria-label="Close chat">
              <i className="bi bi-x-lg"></i>
            </button>
          </div>

          {/* Messages */}
          <div
            ref={bodyRef}
            className="flex-grow-1 overflow-auto px-3 py-3 d-flex flex-column gap-2"
            style={{ overflowX: 'hidden' }}
            aria-live="polite"
          >
            <div
              className="text-light align-self-start"
              style={{ ...bubbleBase, background: 'rgba(148, 163, 184, 0.12)', borderRadius: '16px 16px 16px 4px' }}
            >
              {`Hi! I'm ${firstName}'s AI assistant. Ask me about her skills, projects or experience.`}
            </div>

            {showChips && !busy && (
              <div className="d-flex flex-column align-items-start gap-2 mt-1">
                {SUGGESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendQuestion(q)}
                    className="btn btn-sm btn-outline-info rounded-pill text-start"
                    style={{ fontSize: '13px' }}
                  >
                    {q}
                  </button>
                ))}
                <div className="d-flex flex-wrap gap-2 mt-1">
                  {QUICK_ACTIONS.map((a) => (
                    <button
                      key={a.cmd}
                      type="button"
                      onClick={() => runQuickAction(a)}
                      className="btn btn-sm btn-outline-secondary rounded-pill"
                      style={{ fontSize: '13px' }}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => {
              if (m.role === 'jd') return <JdResult key={m.id} data={m.data} />;
              if (m.role === 'user') {
                return (
                  <div
                    key={m.id}
                    className="align-self-end text-white"
                    style={{ ...bubbleBase, background: '#2563eb', borderRadius: '16px 16px 4px 16px' }}
                  >
                    {m.text}
                  </div>
                );
              }
              const isError = m.role === 'error';
              return (
                <div
                  key={m.id}
                  className="align-self-start"
                  style={{
                    ...bubbleBase,
                    background: isError ? 'rgba(220, 53, 69, 0.14)' : 'rgba(148, 163, 184, 0.12)',
                    color: isError ? '#f87171' : '#e2e8f0',
                    border: isError ? '1px solid rgba(220, 53, 69, 0.35)' : 0,
                    borderRadius: '16px 16px 16px 4px',
                  }}
                >
                  {renderText(m.text)}
                </div>
              );
            })}

            {busy && (
              <div
                className="align-self-start"
                style={{ ...bubbleBase, background: 'rgba(148, 163, 184, 0.12)', borderRadius: '16px 16px 16px 4px', color: '#94a3b8' }}
              >
                <span className="d-inline-flex gap-1 align-items-center" aria-label="Thinking">
                  <span className="ai-dot" />
                  <span className="ai-dot" />
                  <span className="ai-dot" />
                </span>
                {waking && (
                  <div style={{ fontSize: '12px', marginTop: '6px' }}>
                    Waking up the server... the first answer can take up to a minute.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Input */}
          <div
            className="px-3 pt-2 flex-shrink-0"
            style={{
              paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
              borderTop: '1px solid rgba(148, 163, 184, 0.2)',
              background: '#0b1120',
            }}
          >
            {jdMode ? (
              <div>
                <textarea
                  value={jdText}
                  onChange={(e) => setJdText(e.target.value)}
                  maxLength={MAX_JD}
                  rows={5}
                  autoFocus
                  className="ai-input w-100 text-light"
                  style={{
                    minWidth: 0,
                    resize: 'none',
                    background: '#111a2e',
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                    borderRadius: '12px',
                    padding: '10px 14px',
                    fontSize: '14px',
                  }}
                  placeholder="Paste the job description here (responsibilities and requirements)"
                  aria-label="Job description"
                />
                <div className="d-flex align-items-center justify-content-between mt-2">
                  <span style={{ fontSize: '12px', color: jdText.length >= MAX_JD ? '#f87171' : '#64748b' }}>
                    {jdText.length}/{MAX_JD}
                    {jdText.length >= MAX_JD ? ' (only this much is used)' : ''}
                  </span>
                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary rounded-pill"
                      onClick={() => {
                        setJdMode(false);
                        setJdText('');
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary rounded-pill"
                      onClick={runJdMatch}
                      disabled={busy || jdText.trim().length < MIN_JD}
                    >
                      Check match
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary rounded-pill mb-2"
                  style={{ fontSize: '12px' }}
                  onClick={() => {
                    setShowChips(false);
                    setJdMode(true);
                  }}
                  disabled={busy}
                >
                  <i className="bi bi-briefcase me-1"></i>
                  Match a job description
                </button>
            <div className="d-flex align-items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                readOnly={busy}
                maxLength={MAX_QUESTION}
                className="ai-input flex-grow-1 text-light"
                style={{
                  minWidth: 0,
                  background: '#111a2e',
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  borderRadius: '999px',
                  padding: '9px 16px',
                  fontSize: '14px',
                }}
                placeholder={busy ? 'Waiting for the answer...' : 'Ask about her skills or projects'}
                aria-label="Your question"
              />
              <button
                type="button"
                className="ai-send btn btn-primary rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                style={{ width: '38px', height: '38px', padding: 0 }}
                onClick={handleSubmit}
                disabled={busy || !input.trim()}
                aria-label="Send"
              >
                <i className="bi bi-send-fill" style={{ fontSize: '14px' }}></i>
              </button>
            </div>
              </>
            )}
            <div className="text-center mt-2" style={{ fontSize: '11px', color: '#64748b' }}>
              AI can make mistakes. Please verify details on the project pages.
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ChatbotModal;