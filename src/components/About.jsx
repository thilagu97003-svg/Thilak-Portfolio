import React from 'react';
import { useApi } from '../api';
import { profile as fallbackProfile } from '../data/profileData';

// "**word**" -> bold (admin la double stars podra text ku)
const renderBold = (text) =>
  String(text || '')
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <strong key={i} className="text-white">{part.slice(2, -2)}</strong>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    );

const BADGE_ICONS = ['🎓', '🚀', '🏅', '⭐'];
const HIGHLIGHT_ICONS = ['📍', '💼', '🗣️', '✨'];

// Backend answer pannala na idhu dhaan kaattum
const fallbackAbout = {
  heading: 'From Textile Quality Control to AI Full Stack Development',
  intro:
    'With 4+ years of professional background across Quality Control and Academic Lecturing, I developed high attention to detail, structured problem-solving, and clear communication.',
  body:
    'I build complete web and mobile applications, from responsive **React** and **React Native** interfaces to **Django** and **FastAPI** backends with **PostgreSQL**, and add AI features using **Python**, **LangChain**, **RAG** and **LLMs**.',
  badges: ['B.Tech – Anna University (CGPA 8.43)', 'Gen AI & Python Full Stack Program, Completed 2026'],
  highlights: ['Tamil Nadu, India', 'Open for Remote / Full-Time', 'English & Tamil'],
  philosophy: ['Clean Code', 'Pixel Perfect', 'Continuous Learner', 'Agile Mindset'],
  whyHire: [
    { title: 'Precision & Quality', description: 'QA background translates directly into clean, bug-resistant code across both frontend and backend.' },
    { title: 'Strong Communication', description: 'Lecturing background makes cross-team coordination, presentation, and technical documentation effortless.' },
    { title: 'Practical Execution', description: '9 live deployed projects, from React UIs and Django REST APIs with PostgreSQL to AI agents using RAG, built with reusable architecture.' },
  ],
};

const About = () => {
  const profile = useApi('profile', fallbackProfile);
  const about = { ...fallbackAbout, ...(profile.about || {}) };

  return (
    <section id="about" className="py-5" style={{ scrollMarginTop: '70px' }}>
      <div className="container py-lg-4">
        <div className="text-center mb-4 pb-2">
          <span className="text-primary fw-semibold small text-uppercase tracking-wider">Background</span>
          <h2 className="display-6 fw-bold text-light mt-1">
            About <span className="gradient-text">Me</span>
          </h2>
        </div>

        <div className="row g-4 align-items-stretch">
          {/* Left column */}
          <div className="col-lg-7 d-flex flex-column justify-content-between">
            <div className="p-4 p-md-4 rounded-4 bg-dark bg-opacity-50 border border-secondary border-opacity-25 h-100 d-flex flex-column justify-content-between shadow-sm">
              <div>
                <h3 className="h4 fw-bold text-light mb-3">{about.heading}</h3>
                <p className="text-secondary mb-3" style={{ fontSize: '15.5px', lineHeight: '1.7' }}>
                  {renderBold(about.intro)}
                </p>
                <p className="text-secondary mb-3" style={{ fontSize: '15.5px', lineHeight: '1.7' }}>
                  {renderBold(about.body)}
                </p>

                <div className="d-flex flex-wrap gap-2 mb-4">
                  {about.badges.map((b, i) => (
                    <span key={b} className="badge bg-dark border border-secondary border-opacity-50 text-light px-3 py-2 rounded-pill fw-normal" style={{ fontSize: '12.5px' }}>
                      {BADGE_ICONS[i % BADGE_ICONS.length]} {b}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-top border-secondary border-opacity-25">
                <span className="text-primary fw-bold text-uppercase d-block mb-3" style={{ fontSize: '12px', letterSpacing: '0.5px' }}>
                  Quick Highlights
                </span>
                <div className="d-flex flex-wrap gap-2">
                  {about.highlights.map((h, i) => (
                    <span key={h} className="badge bg-dark border border-secondary border-opacity-25 text-secondary px-3 py-2 rounded-pill">
                      {HIGHLIGHT_ICONS[i % HIGHLIGHT_ICONS.length]} {h}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right column */}
          <div className="col-lg-5">
            <div className="h-100 p-4 rounded-4 bg-dark bg-opacity-75 border border-secondary border-opacity-25 shadow-lg d-flex flex-column justify-content-between">
              <div>
                <h4 className="h4 fw-bold text-light mb-4">Why Hire Me?</h4>

                <div className="d-flex flex-column gap-3 mb-4">
                  {about.whyHire.map((item) => (
                    <div key={item.title} className="d-flex align-items-start gap-3">
                      <i className="bi bi-check-circle-fill text-primary fs-5 mt-0.5"></i>
                      <div>
                        <strong className="text-light d-block mb-1" style={{ fontSize: '14.5px' }}>{item.title}</strong>
                        <span className="text-secondary" style={{ fontSize: '13.5px', lineHeight: '1.6' }}>
                          {item.description}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-top border-secondary border-opacity-25 pt-3 mb-4">
                  <span className="text-secondary small d-block mb-2">Core Philosophy:</span>
                  <div className="d-flex flex-wrap gap-2">
                    {about.philosophy.map((p) => (
                      <span key={p} className="badge bg-secondary bg-opacity-25 text-light fw-normal py-1.5 px-2.5" style={{ fontSize: '11px' }}>
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <a href="#contact" className="btn btn-outline-primary w-100 rounded-pill py-2.5 fw-medium">
                Let's Discuss Opportunities <i className="bi bi-arrow-right ms-1"></i>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default About;