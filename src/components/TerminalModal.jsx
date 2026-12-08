import React, { useState, useRef, useEffect } from 'react';
import { useApi, askApi } from '../api';
import { profile as fallbackProfile } from '../data/profileData';
import { skills as fallbackSkills } from '../data/skillsData';
import { projects as fallbackProjects } from '../data/projectsData';

const SKILL_LABELS = { frontend: 'Frontend', backend: 'Backend & DB', ai: 'Generative AI', tools: 'Tools & Workflow', qa: 'Testing & QA' };
const MAX_QUESTION = 300;
const URL_RE = /(https?:\/\/[^\s)]*[^\s).,;!?])/g;

const SUGGESTIONS = [
  'Which projects use Docker?',
  'Does she have RAG experience?',
  'Is she open to remote work?',
];
const KNOWN_COMMANDS = ['', 'help', 'bio', 'skills', 'stack', 'projects', 'contact', 'clear', 'exit'];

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

const TerminalModal = () => {
  const profile = useApi('profile', fallbackProfile);
  const skills = useApi('skills', fallbackSkills);
  const projects = useApi('projects', fallbackProjects);
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [showChips, setShowChips] = useState(true);
  const [showTeaser, setShowTeaser] = useState(false);
  const [history, setHistory] = useState([
    { type: 'system', text: `Welcome to ${profile.displayName}'s Interactive Terminal v1.0` },
    { type: 'system', text: "Type 'help' for commands, or just ask a question about my skills and projects." }
  ]);
  const inputRef = useRef(null);
  const bodyRef = useRef(null);
  const chatRef = useRef([]); // last few Q&A messages, so follow-up questions work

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

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [history, showChips]);

  const runAsk = async (question, baseHistory) => {
    const loadingId = Date.now();
    setBusy(true);
    setHistory([...baseHistory, { id: loadingId, type: 'system', text: 'Thinking...' }]);

    // If the free backend was asleep, tell the visitor why it is slow
    const wakeTimer = setTimeout(() => {
      setHistory((h) =>
        h.map((item) =>
          item.id === loadingId
            ? { ...item, text: 'Waking up the server... the first answer can take up to a minute.' }
            : item
        )
      );
    }, 4000);

    let result;
    try {
      const answer = await askApi(question, chatRef.current);
      chatRef.current = [
        ...chatRef.current,
        { role: 'user', content: question },
        { role: 'assistant', content: answer },
      ].slice(-6);
      result = [
        { type: 'output', text: answer.replace(/\*\*/g, '') },
        { type: 'system', text: 'AI can make mistakes. Please verify details on the project pages.' },
      ];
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
      result = [{ type: 'error', text: message }];
    }

    clearTimeout(wakeTimer);
    setHistory((h) => [...h.filter((item) => item.id !== loadingId), ...result]);
    setBusy(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  // Validates a question, then sends it to the AI
  const submitQuestion = (question, newHistory) => {
    setShowChips(false);
    if (!question) {
      setHistory([
        ...newHistory,
        { type: 'output', text: 'Usage: ask <your question>\nExample: ask Which projects use Docker?' }
      ]);
      setInput('');
      return;
    }
    if (question.length > MAX_QUESTION) {
      setHistory([
        ...newHistory,
        {
          type: 'error',
          text: `Please keep your question under ${MAX_QUESTION} characters (you typed ${question.length}).`
        }
      ]);
      setInput('');
      return;
    }
    setInput('');
    runAsk(question, newHistory);
  };

  // Clicking a suggestion chip
  const askSuggestion = (question) => {
    if (busy) return;
    submitQuestion(question, [...history, { type: 'user', text: `$ ${question}` }]);
  };

  const handleCommand = (e) => {
    if (e.key !== 'Enter' || busy) return;

    const raw = input.trim();
    const cmd = raw.toLowerCase();
    const newHistory = [...history, { type: 'user', text: `$ ${input}` }];

    if (raw) setShowChips(false);

    const isAsk = cmd === 'ask' || cmd.startsWith('ask ');
    // Not a known command, but looks like a sentence or ends with "?" -> treat it as a question
    const looksLikeQuestion =
      !isAsk && !KNOWN_COMMANDS.includes(cmd) && (raw.endsWith('?') || raw.split(/\s+/).length >= 3);

    if (isAsk) {
      submitQuestion(raw.slice(3).trim(), newHistory);
      return;
    }
    if (looksLikeQuestion) {
      submitQuestion(raw, newHistory);
      return;
    }

    switch (cmd) {
      case 'help':
        newHistory.push({
          type: 'output',
          text: 'Available commands:\n  • ask <question> : Ask the AI about my skills & projects\n  • bio       : Quick summary about me\n  • skills    : Technical stack\n  • projects  : Major built applications\n  • contact   : Email & social links\n  • clear     : Clear terminal history\n  • exit      : Close terminal\n\nTip: you can also type a question directly, no "ask" needed.'
        });
        break;
      case 'bio':
        newHistory.push({ type: 'output', text: profile.bio });
        break;
      case 'skills':
      case 'stack': {
        const lines = Object.keys(SKILL_LABELS)
          .map((key) => ({ key, list: skills.filter((item) => item.category === key) }))
          .filter((group) => group.list.length > 0)
          .map((group) => `  • ${SKILL_LABELS[group.key]}: ${group.list.map((item) => item.name).join(', ')}`);
        newHistory.push({ type: 'output', text: `Technical stack:\n${lines.join('\n')}` });
        break;
      }
      case 'projects':
        newHistory.push({
          type: 'output',
          text: projects.map((project, i) => `${i + 1}. ${project.title}`).join('\n')
        });
        break;
      case 'contact':
        newHistory.push({
          type: 'output',
          text: `Email: ${profile.email}\nGitHub: ${profile.githubUrl.replace(/^https?:\/\//, '')}\nLinkedIn: ${profile.linkedinUrl.replace(/^https?:\/\/(www\.)?/, '')}`
        });
        break;
      case 'clear':
        setHistory([]);
        setInput('');
        return;
      case 'exit':
        setIsOpen(false);
        setInput('');
        return;
      case '':
        break;
      default:
        newHistory.push({
          type: 'error',
          text: `Command not found: "${cmd}". Type 'help' for available commands.`
        });
    }

    setHistory(newHistory);
    setInput('');
  };

  return (
    <>
      {/* Floating "Ask AI" bubble */}
      <style>{`
        @keyframes aiPulse {
          0% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0.55); }
          70% { box-shadow: 0 0 0 14px rgba(59, 130, 246, 0); }
          100% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0); }
        }
        .ai-fab { animation: aiPulse 2.2s infinite; }
      `}</style>
      <div
        style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          zIndex: 1050,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: '10px'
        }}
      >
        {showTeaser && !isOpen && (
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

      {/* Terminal Modal Window */}
      {isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.65)',
            zIndex: 1060,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={() => setIsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="rounded-3 shadow-lg overflow-hidden border border-secondary border-opacity-50"
            style={{
              width: '100%',
              maxWidth: '580px',
              height: '380px',
              backgroundColor: '#0b1120',
              fontFamily: 'monospace',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            {/* Window Title Bar */}
            <div className="d-flex align-items-center justify-content-between px-3 py-2 bg-dark border-bottom border-secondary border-opacity-25">
              <div className="d-flex gap-2">
                <span className="rounded-circle bg-danger" style={{ width: '10px', height: '10px' }} />
                <span className="rounded-circle bg-warning" style={{ width: '10px', height: '10px' }} />
                <span className="rounded-circle bg-success" style={{ width: '10px', height: '10px' }} />
              </div>
              <span className="text-secondary small">{profile.displayName.toLowerCase()}@portfolio:~</span>
              <button
                type="button"
                className="btn-close btn-close-white btn-sm"
                onClick={() => setIsOpen(false)}
                aria-label="Close"
              />
            </div>

            {/* Terminal Body */}
            <div
              ref={bodyRef}
              className="p-3 text-start overflow-auto flex-grow-1"
              style={{ fontSize: '13px', lineHeight: '1.6' }}
            >
              {history.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className={`mb-1 ${
                    item.type === 'error'
                      ? 'text-danger'
                      : item.type === 'user'
                      ? 'text-info'
                      : item.type === 'system'
                      ? 'text-secondary'
                      : 'text-light'
                  }`}
                  style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                >
                  {renderText(item.text)}
                </div>
              ))}

              {/* Suggestion chips (hidden after the first command) */}
              {showChips && !busy && (
                <div className="d-flex flex-wrap gap-2 mt-2 mb-1">
                  {SUGGESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => askSuggestion(q)}
                      className="btn btn-sm btn-outline-info rounded-pill"
                      style={{ fontSize: '12px' }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {/* Input Prompt */}
              <div className="d-flex align-items-center gap-2 mt-2">
                <span className="text-success">$</span>
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleCommand}
                  readOnly={busy}
                  className="bg-transparent border-0 text-light p-0 flex-grow-1 outline-none"
                  style={{ outline: 'none', caretColor: '#38bdf8' }}
                  placeholder={busy ? 'waiting for the answer...' : 'type a command or ask a question...'}
                  autoFocus
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default TerminalModal;