import React from 'react';
import {
  AbsoluteFill,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  Bot,
  Brain,
  Briefcase,
  CheckCircle2,
  Command,
  Cpu,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Globe,
  HeartHandshake,
  Mail,
  MessageSquarePlus,
  Mic,
  Radar,
  SearchCheck,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';

export const FPS = 60;
export const TOTAL_FRAMES = 3360; // 56 seconds @ 60fps

const FONT_SANS =
  "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
const FONT_MONO = "'JetBrains Mono', Consolas, 'Courier New', monospace";

const COLORS = {
  bg: '#06080d',
  card: 'rgba(13, 18, 28, 0.84)',
  border: 'rgba(255, 255, 255, 0.11)',
  indigo: '#6366f1',
  indigoLight: '#a5b4fc',
  emerald: '#10b981',
  emeraldLight: '#6ee7b7',
  cyan: '#38bdf8',
  amber: '#fbbf24',
  text1: '#f8fafc',
  text2: '#cbd5e1',
  text3: '#94a3b8',
};

const BackdropImage: React.FC<{
  src: string;
  opacity?: number;
  zoomFrom?: number;
  zoomTo?: number;
  blurPx?: number;
  durationFrames: number;
}> = ({
  src,
  opacity = 0.72,
  zoomFrom = 1.0,
  zoomTo = 1.1,
  blurPx = 0,
  durationFrames,
}) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, durationFrames], [zoomFrom, zoomTo], {
    extrapolateRight: 'clamp',
  });
  const fadeIn = interpolate(frame, [0, 18], [0, opacity], {
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(
    frame,
    [durationFrames - 18, durationFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, overflow: 'hidden' }}>
      <Img
        src={staticFile(src)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          opacity: fadeIn * fadeOut,
          transform: `scale(${scale})`,
          filter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
        }}
      />
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(6,8,13,0.12) 0%, rgba(6,8,13,0.8) 78%, rgba(6,8,13,0.97) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};

const SceneProgressBar: React.FC = () => {
  const frame = useCurrentFrame();
  const pct = (frame / TOTAL_FRAMES) * 100;
  return (
    <div
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: 4,
        background: 'rgba(255,255,255,0.06)',
        zIndex: 50,
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          background: `linear-gradient(90deg, ${COLORS.indigo}, ${COLORS.emerald})`,
        }}
      />
    </div>
  );
};

const TopTag: React.FC<{
  text: string;
  icon?: React.ReactNode;
  emerald?: boolean;
}> = ({ text, icon, emerald = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
  const opacity = interpolate(s, [0, 1], [0, 1]);
  const y = interpolate(s, [0, 1], [-14, 0]);
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: '9px 20px',
        borderRadius: 999,
        background: emerald
          ? 'rgba(16, 185, 129, 0.14)'
          : 'rgba(99, 102, 241, 0.14)',
        border: emerald
          ? '1px solid rgba(110, 231, 183, 0.34)'
          : '1px solid rgba(165, 180, 252, 0.3)',
        color: emerald ? COLORS.emeraldLight : COLORS.indigoLight,
        fontFamily: FONT_MONO,
        fontSize: 17,
        fontWeight: 600,
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
        opacity,
        transform: `translateY(${y}px)`,
      }}
    >
      {icon}
      <span>{text}</span>
    </div>
  );
};

/* SCENE 1: HOOK (0 - 270 frames / 4.5s) */
const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const phrases = [
    { label: 'Scattered portals. Ghost jobs.', start: 8 },
    { label: 'Generic CVs. Endless forms.', start: 58 },
    { label: 'Self-doubt along the grind.', start: 108 },
  ];

  const mainAppear = spring({
    frame: Math.max(0, frame - 165),
    fps,
    config: { damping: 15, stiffness: 115 },
  });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_SANS }}>
      <BackdropImage
        src="frames/frame1_hook.jpg"
        opacity={0.82}
        zoomFrom={1.0}
        zoomTo={1.12}
        durationFrames={270}
      />
      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          padding: 80,
          textAlign: 'center',
        }}
      >
        {frame < 178 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {phrases.map((p, idx) => {
              const s = spring({
                frame: Math.max(0, frame - p.start),
                fps,
                config: { damping: 14, stiffness: 140 },
              });
              const fadeOut = interpolate(frame, [150, 175], [1, 0], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              });
              return (
                <div
                  key={idx}
                  style={{
                    fontSize: 58,
                    fontWeight: 700,
                    letterSpacing: '-0.03em',
                    color: idx === 2 ? COLORS.emeraldLight : COLORS.text1,
                    opacity: frame >= p.start ? s * fadeOut : 0,
                    transform: `translateY(${interpolate(s, [0, 1], [26, 0])}px)`,
                  }}
                >
                  {p.label}
                </div>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              maxWidth: 1280,
              opacity: mainAppear,
              transform: `scale(${interpolate(mainAppear, [0, 1], [0.94, 1])})`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 22,
            }}
          >
            <TopTag
              text="Offline-First · Zero Cloud Leaks"
              icon={<ShieldCheck size={18} color={COLORS.emeraldLight} />}
            />
            <div
              style={{
                fontSize: 74,
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: '-0.035em',
                color: COLORS.text1,
              }}
            >
              One AI Workspace for{' '}
              <span
                style={{
                  background: `linear-gradient(120deg, ${COLORS.indigoLight}, ${COLORS.emeraldLight})`,
                  WebkitBackgroundClip: 'text',
                  color: 'transparent',
                }}
              >
                Execution &amp; Clarity.
              </span>
            </div>
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* SCENE 2: TITLE REVEAL (270 - 480 frames / 3.5s) */
const Scene2Reveal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoScale = spring({ frame, fps, config: { damping: 14, stiffness: 105 } });
  const subAppear = spring({
    frame: Math.max(0, frame - 20),
    fps,
    config: { damping: 16, stiffness: 110 },
  });
  const badgesAppear = spring({
    frame: Math.max(0, frame - 42),
    fps,
    config: { damping: 16, stiffness: 110 },
  });

  const pills = [
    { icon: <Cpu size={18} color={COLORS.emeraldLight} />, label: 'Local Ollama · Qwen 2.5' },
    { icon: <Brain size={18} color={COLORS.indigoLight} />, label: 'Hybrid Vector RAG' },
    { icon: <Globe size={18} color={COLORS.cyan} />, label: 'Browser Agent + CRM' },
    { icon: <HeartHandshake size={18} color={COLORS.emeraldLight} />, label: 'Islamic EQ + Voice' },
  ];

  return (
    <AbsoluteFill style={{ fontFamily: FONT_SANS }}>
      <BackdropImage
        src="frames/frame2_rag.jpg"
        opacity={0.62}
        zoomFrom={1.06}
        zoomTo={1.0}
        blurPx={2}
        durationFrames={210}
      />
      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          textAlign: 'center',
          padding: 80,
          gap: 26,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 22,
            opacity: logoScale,
            transform: `scale(${interpolate(logoScale, [0, 1], [0.88, 1])})`,
          }}
        >
          <div
            style={{
              width: 86,
              height: 86,
              borderRadius: 24,
              background: `linear-gradient(135deg, ${COLORS.indigo}, ${COLORS.emerald})`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 24px 60px rgba(99,102,241,0.45)',
            }}
          >
            <Zap size={44} color="#ffffff" />
          </div>
          <span
            style={{
              fontSize: 94,
              fontWeight: 800,
              letterSpacing: '-0.04em',
              color: COLORS.text1,
            }}
          >
            EdgeHire Copilot
          </span>
        </div>

        <div
          style={{
            fontSize: 33,
            fontWeight: 500,
            color: COLORS.text2,
            opacity: subAppear,
            transform: `translateY(${interpolate(subAppear, [0, 1], [18, 0])}px)`,
          }}
        >
          Full-Stack Desktop AI Agent, Career CRM &amp; Personal Mentor
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 14,
            marginTop: 8,
            opacity: badgesAppear,
            transform: `translateY(${interpolate(badgesAppear, [0, 1], [20, 0])}px)`,
          }}
        >
          {pills.map((p, i) => (
            <div
              key={i}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '13px 22px',
                borderRadius: 999,
                background: COLORS.card,
                border: `1px solid ${COLORS.border}`,
                color: COLORS.text1,
                fontSize: 20,
                fontWeight: 600,
              }}
            >
              {p.icon}
              <span>{p.label}</span>
            </div>
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* SCENE 3: DISCOVERY, FIT SCANNER & GHOST SHIELD (480 - 930 frames / 7.5s) */
const Scene3DiscoveryRadar: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const features = [
    {
      delay: 18,
      icon: <Globe size={28} color={COLORS.cyan} />,
      tag: 'MULTI-PORTAL WEBVIEW',
      title: '6 Portals + Morning Mission',
      desc: 'Embedded LinkedIn, NaukriGulf, Indeed UAE, Naukri, Bayt & Gmail alongside live ATS company boards.',
      pill: 'Automated Queue · 55 Saved',
      color: COLORS.cyan,
    },
    {
      delay: 55,
      icon: <SearchCheck size={28} color={COLORS.indigoLight} />,
      tag: 'SEMANTIC FIT ENGINE',
      title: 'Scan Open or Pasted JD',
      desc: 'Paste any WhatsApp/email JD or scan the open browser tab for instant ATS keyword coverage & match score.',
      pill: 'Real-Time Skill Gap Score',
      color: COLORS.indigoLight,
    },
    {
      delay: 95,
      icon: <ShieldAlert size={28} color={COLORS.emeraldLight} />,
      tag: 'RISK & TRAPS SHIELD',
      title: 'Ghost-Job & Agency Filter',
      desc: 'Automatically tags Direct & Active openings vs. staffing reposts, rigid years gates, or language blockers.',
      pill: 'Direct & Active ✓ Verified',
      color: COLORS.emeraldLight,
    },
    {
      delay: 135,
      icon: <Radar size={28} color={COLORS.amber} />,
      tag: 'DEEP INTEL',
      title: 'Company X-Ray Briefing',
      desc: 'Generates instant company tech stack, hiring signals, and customized Week-1 problem angles before you apply.',
      pill: '1-Click Architecture Context',
      color: COLORS.amber,
    },
  ];

  return (
    <AbsoluteFill style={{ fontFamily: FONT_SANS }}>
      <BackdropImage
        src="frames/frame1_hook.jpg"
        opacity={0.34}
        zoomFrom={1.08}
        zoomTo={1.0}
        blurPx={5}
        durationFrames={450}
      />

      <AbsoluteFill style={{ padding: '64px 96px', gap: 34 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
            textAlign: 'center',
          }}
        >
          <TopTag
            text="Discovery, Fit Scoring & Ghost-Job Radar"
            icon={<Radar size={18} color={COLORS.cyan} />}
          />
          <div
            style={{
              fontSize: 54,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              color: COLORS.text1,
            }}
          >
            Find Only High-Signal Roles. Skip the Noise.
          </div>
        </div>

        <div
          style={{
            flex: 1,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 28,
          }}
        >
          {features.map((f, i) => {
            const s = spring({
              frame: Math.max(0, frame - f.delay),
              fps,
              config: { damping: 14, stiffness: 115 },
            });
            return (
              <div
                key={i}
                style={{
                  padding: '30px 34px',
                  borderRadius: 24,
                  background: COLORS.card,
                  border: `1px solid ${COLORS.border}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  opacity: frame >= f.delay ? s : 0,
                  transform: `translateY(${interpolate(s, [0, 1], [28, 0])}px)`,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 15,
                        fontWeight: 700,
                        color: f.color,
                        letterSpacing: '0.07em',
                      }}
                    >
                      {f.tag}
                    </span>
                    {f.icon}
                  </div>
                  <div style={{ fontSize: 30, fontWeight: 700, color: COLORS.text1 }}>
                    {f.title}
                  </div>
                  <div style={{ fontSize: 20, lineHeight: 1.48, color: COLORS.text3 }}>
                    {f.desc}
                  </div>
                </div>
                <div
                  style={{
                    alignSelf: 'flex-start',
                    padding: '8px 14px',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.04)',
                    border: `1px solid ${COLORS.border}`,
                    fontFamily: FONT_MONO,
                    fontSize: 15,
                    color: f.color,
                    fontWeight: 600,
                  }}
                >
                  {f.pill}
                </div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* SCENE 4: LOCAL HYBRID-VECTOR RAG & GUARDRAILS (930 - 1380 frames / 7.5s) */
const Scene4RagArchitecture: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pulseX1 = interpolate(frame % 90, [0, 90], [0, 1]);

  const nodes = [
    {
      delay: 20,
      badge: '1. VERIFIED SOURCE',
      title: 'Profile + Experience RAG',
      desc: 'profile.json & project evidence indexed locally into structured embeddings.',
      metric: '97 Grounded Vector Chunks',
      color: COLORS.cyan,
      icon: <FileCheck2 size={28} color={COLORS.cyan} />,
    },
    {
      delay: 60,
      badge: '2. LOCAL HYBRID ENGINE',
      title: 'Ollama Qwen 2.5 + Rerank',
      desc: 'nomic-embed-text cosine similarity + keyword hybrid rerank on local RTX GPU.',
      metric: '100% Private · Zero PII Leak',
      color: COLORS.indigoLight,
      icon: <Brain size={28} color={COLORS.indigoLight} />,
    },
    {
      delay: 100,
      badge: '3. STRICT CRITIC & SAFETY',
      title: '1.2s Circuit Breaker',
      desc: 'Self-critic strips clichés, enforces verified numbers & custom Tone / Length controls.',
      metric: '0% Hallucinated Claims',
      color: COLORS.emeraldLight,
      icon: <ShieldCheck size={28} color={COLORS.emeraldLight} />,
    },
  ];

  return (
    <AbsoluteFill style={{ fontFamily: FONT_SANS }}>
      <BackdropImage
        src="frames/frame2_rag.jpg"
        opacity={0.34}
        zoomFrom={1.03}
        zoomTo={1.12}
        blurPx={6}
        durationFrames={450}
      />
      <AbsoluteFill style={{ padding: '74px 96px', justifyContent: 'space-between' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
            textAlign: 'center',
          }}
        >
          <TopTag
            text="Local Hybrid-Vector RAG & Guardrails"
            icon={<Cpu size={18} color={COLORS.indigoLight} />}
          />
          <div
            style={{
              fontSize: 54,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              color: COLORS.text1,
            }}
          >
            Every Word Grounded in Your Real Work.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 26,
          }}
        >
          {nodes.map((n, i) => {
            const s = spring({
              frame: Math.max(0, frame - n.delay),
              fps,
              config: { damping: 14, stiffness: 110 },
            });
            return (
              <React.Fragment key={i}>
                <div
                  style={{
                    width: 470,
                    padding: '34px 32px',
                    borderRadius: 24,
                    background: COLORS.card,
                    border: `1px solid ${COLORS.border}`,
                    boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
                    opacity: frame >= n.delay ? s : 0,
                    transform: `translateY(${interpolate(s, [0, 1], [32, 0])}px)`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 16,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 15,
                        fontWeight: 700,
                        color: n.color,
                      }}
                    >
                      {n.badge}
                    </span>
                    {n.icon}
                  </div>
                  <div style={{ fontSize: 30, fontWeight: 700, color: COLORS.text1 }}>
                    {n.title}
                  </div>
                  <div style={{ fontSize: 20, lineHeight: 1.5, color: COLORS.text3 }}>
                    {n.desc}
                  </div>
                  <div
                    style={{
                      marginTop: 6,
                      padding: '10px 14px',
                      borderRadius: 12,
                      background: 'rgba(255,255,255,0.04)',
                      border: `1px solid ${COLORS.border}`,
                      fontFamily: FONT_MONO,
                      fontSize: 15,
                      color: n.color,
                      fontWeight: 600,
                    }}
                  >
                    ✓ {n.metric}
                  </div>
                </div>
                {i < 2 && (
                  <div
                    style={{
                      width: 64,
                      height: 4,
                      borderRadius: 99,
                      background: 'rgba(255,255,255,0.12)',
                      position: 'relative',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: `${pulseX1 * 100 - 30}%`,
                        width: 26,
                        height: '100%',
                        background: `linear-gradient(90deg, transparent, ${COLORS.emeraldLight}, transparent)`,
                      }}
                    />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        <div
          style={{
            textAlign: 'center',
            fontFamily: FONT_MONO,
            fontSize: 19,
            color: COLORS.text3,
          }}
        >
          AI Controls: Tone · Length · Strict Critique Pass · Sub-Second Retrieval
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* SCENE 5: CTRL+K, AUTOFILL, VISUAL CHECK & PDF STUDIO (1380 - 1890 frames / 8.5s) */
const Scene5AutofillAndPdf: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const winS = spring({ frame, fps, config: { damping: 16, stiffness: 100 } });
  const paletteAppear = spring({
    frame: Math.max(0, frame - 90),
    fps,
    config: { damping: 15, stiffness: 135 },
  });
  const rightCardsAppear = spring({
    frame: Math.max(0, frame - 245),
    fps,
    config: { damping: 15, stiffness: 120 },
  });

  const typedLen = Math.min(20, Math.floor(Math.max(0, frame - 115) / 3));
  const typedCmd = 'autofill & common cv'.slice(0, typedLen);

  return (
    <AbsoluteFill style={{ fontFamily: FONT_SANS }}>
      <BackdropImage
        src="frames/frame3_agent.jpg"
        opacity={0.42}
        zoomFrom={1.0}
        zoomTo={1.1}
        blurPx={4}
        durationFrames={510}
      />
      <AbsoluteFill style={{ padding: '52px 90px', gap: 24 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <TopTag
              text="Shadow-DOM Autofill · Visual Check · Resume Studio"
              icon={<Command size={17} color={COLORS.cyan} />}
            />
            <div
              style={{
                fontSize: 45,
                fontWeight: 800,
                letterSpacing: '-0.03em',
                color: COLORS.text1,
              }}
            >
              Autofill Forms, Catch Mistakes &amp; Ship 1-Page PDFs
            </div>
          </div>

          <div
            style={{
              padding: '13px 20px',
              borderRadius: 14,
              background: COLORS.card,
              border: `1px solid ${COLORS.border}`,
              fontFamily: FONT_MONO,
              fontSize: 17,
              color: COLORS.emeraldLight,
            }}
          >
            Human-in-the-Loop · Pre-Submit Audit
          </div>
        </div>

        <div
          style={{
            flex: 1,
            borderRadius: 24,
            background: '#0b0e14',
            border: `1px solid ${COLORS.border}`,
            boxShadow: '0 32px 90px rgba(0,0,0,0.72)',
            display: 'flex',
            overflow: 'hidden',
            position: 'relative',
            opacity: winS,
            transform: `scale(${interpolate(winS, [0, 1], [0.96, 1])})`,
          }}
        >
          {/* Left Rail */}
          <div
            style={{
              width: 230,
              background: '#0e131d',
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              borderRight: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontSize: 20,
                fontWeight: 700,
                color: COLORS.text1,
                marginBottom: 8,
              }}
            >
              <Zap size={20} color={COLORS.indigoLight} />
              <span>EdgeHire</span>
            </div>
            {[
              { label: 'Work Desk', active: true },
              { label: 'Saved Jobs (55)', active: false },
              { label: 'Applied CRM (106)', active: false },
              { label: 'Mock Interview', active: false },
              { label: 'Resume Studio', active: false },
              { label: 'RAG Vectors (97)', active: false },
            ].map((it, idx) => (
              <div
                key={idx}
                style={{
                  padding: '9px 13px',
                  borderRadius: 10,
                  background: it.active ? 'rgba(99,102,241,0.18)' : 'transparent',
                  color: it.active ? COLORS.indigoLight : COLORS.text3,
                  fontSize: 15,
                  fontWeight: 600,
                }}
              >
                {it.label}
              </div>
            ))}
          </div>

          {/* Center Form Automation Grid */}
          <div
            style={{
              flex: 1,
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              background: '#090c12',
            }}
          >
            <div
              style={{
                height: 42,
                borderRadius: 12,
                background: '#131926',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 18px',
                fontFamily: FONT_MONO,
                fontSize: 14,
                color: COLORS.text3,
              }}
            >
              <span>Shadow-DOM Smart Autofill + Essay Writer</span>
              <span style={{ color: COLORS.emeraldLight }}>● Pre-Submit Audit Ready</span>
            </div>

            <div
              style={{
                flex: 1,
                borderRadius: 18,
                background: '#111622',
                padding: 22,
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 16,
              }}
            >
              {[
                { k: '1-Click Shadow-DOM Fill', v: 'Inputs, dropdowns & CV uploaded automatically' },
                { k: 'Pre-Submit Mistake Check', v: '0 missing fields · Notice & Visa verified' },
                { k: 'Visual Form Check (AI Eyes)', v: 'Screenshot DOM scan confirms visual state' },
                { k: 'Grounded Essay Drafting', v: 'Answers cite 500+ fleet & 99.9% uptime metrics' },
              ].map((f, i) => {
                const filled = frame > 35 + i * 24;
                return (
                  <div
                    key={i}
                    style={{
                      padding: 18,
                      borderRadius: 14,
                      background: 'rgba(255,255,255,0.03)',
                      border: `1px solid ${
                        filled ? 'rgba(16,185,129,0.35)' : 'rgba(255,255,255,0.07)'
                      }`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 14,
                        fontFamily: FONT_MONO,
                        color: COLORS.text3,
                      }}
                    >
                      {f.k}
                    </span>
                    <span
                      style={{
                        fontSize: 18,
                        fontWeight: 600,
                        color: filled ? COLORS.emeraldLight : COLORS.text3,
                      }}
                    >
                      {filled ? `✓ ${f.v}` : 'Scanning Shadow-DOM…'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right PDF Output Column */}
          <div
            style={{
              width: 440,
              background: '#0d111a',
              padding: 24,
              borderLeft: '1px solid rgba(255,255,255,0.06)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: COLORS.indigoLight }}>
                Resume &amp; Brief Generators
              </div>
              <div style={{ fontSize: 16, lineHeight: 1.5, color: COLORS.text2 }}>
                Tailor CVs per JD, export Week-1 technical Solution Briefs, or
                download your share-ready Common Master PDF with one click.
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                opacity: rightCardsAppear,
                transform: `translateY(${interpolate(rightCardsAppear, [0, 1], [18, 0])}px)`,
              }}
            >
              <div
                style={{
                  padding: 16,
                  borderRadius: 14,
                  background: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontFamily: FONT_MONO,
                    fontSize: 14,
                    color: COLORS.emeraldLight,
                    fontWeight: 700,
                  }}
                >
                  <Download size={16} />
                  <span>DOWNLOAD COMMON PDF</span>
                </div>
                <div style={{ fontSize: 19, fontWeight: 700, color: COLORS.text1, marginTop: 4 }}>
                  1 Page · Scale 0.658 · 111 KB
                </div>
              </div>

              <div
                style={{
                  padding: 16,
                  borderRadius: 14,
                  background: 'rgba(99, 102, 241, 0.14)',
                  border: '1px solid rgba(165, 180, 252, 0.32)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontFamily: FONT_MONO,
                    fontSize: 14,
                    color: COLORS.indigoLight,
                    fontWeight: 700,
                  }}
                >
                  <FileText size={16} />
                  <span>WEEK-1 SOLUTION BRIEF PDF</span>
                </div>
                <div style={{ fontSize: 17, fontWeight: 600, color: COLORS.text2, marginTop: 4 }}>
                  Custom 3-Node Architecture + 10-Day Plan
                </div>
              </div>
            </div>
          </div>

          {/* Floating Ctrl+K Command Palette */}
          {frame >= 90 && frame < 245 && (
            <AbsoluteFill
              style={{
                background: 'rgba(4, 6, 10, 0.56)',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <div
                style={{
                  width: 680,
                  borderRadius: 20,
                  background: '#131926',
                  border: '1px solid rgba(165, 180, 252, 0.35)',
                  boxShadow: '0 32px 80px rgba(0,0,0,0.85)',
                  overflow: 'hidden',
                  opacity: paletteAppear,
                  transform: `scale(${interpolate(paletteAppear, [0, 1], [0.92, 1])})`,
                }}
              >
                <div
                  style={{
                    padding: '18px 22px',
                    borderBottom: '1px solid rgba(255,255,255,0.08)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    fontSize: 20,
                    color: COLORS.text1,
                    fontFamily: FONT_MONO,
                  }}
                >
                  <Command size={20} color={COLORS.indigoLight} />
                  <span>{typedCmd}</span>
                  <span style={{ color: COLORS.indigoLight }}>|</span>
                </div>
                <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {[
                    { t: 'Smart Autofill Form (Shadow-DOM)', k: 'Fill', active: true },
                    { t: 'Download Common Resume PDF (Share Ready)', k: 'Share', active: false },
                    { t: 'Visual Form Check (AI Eyes)', k: 'Vision', active: false },
                    { t: 'Generate Week-1 Solution Brief PDF', k: 'Brief', active: false },
                  ].map((cmd, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '12px 16px',
                        borderRadius: 12,
                        background: cmd.active ? 'rgba(99,102,241,0.22)' : 'transparent',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 18,
                        color: cmd.active ? COLORS.text1 : COLORS.text2,
                        fontWeight: 600,
                      }}
                    >
                      <span>{cmd.t}</span>
                      <span
                        style={{
                          fontFamily: FONT_MONO,
                          fontSize: 14,
                          padding: '4px 10px',
                          borderRadius: 8,
                          background: 'rgba(255,255,255,0.08)',
                          color: COLORS.indigoLight,
                        }}
                      >
                        {cmd.k}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </AbsoluteFill>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* SCENE 6: OUTREACH, GMAIL CRM, VOICE & 2-WAY TELEGRAM (1890 - 2340 frames / 7.5s) */
const Scene6OutreachOpsVoice: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const bars = Array.from({ length: 18 }, (_, i) =>
    Math.round(14 + Math.abs(Math.sin(frame * 0.16 + i * 0.5)) * 42)
  );

  const cards = [
    {
      delay: 15,
      icon: <MessageSquarePlus size={26} color={COLORS.indigoLight} />,
      tag: 'LINKEDIN OUTREACH AGENT',
      title: 'Draft DM + Auto-Attach CV PDF',
      desc: 'Writes personalized recruiter messages with your greeting & automatically attaches your tailored PDF inside LinkedIn.',
      accent: COLORS.indigoLight,
    },
    {
      delay: 50,
      icon: <Mail size={26} color={COLORS.cyan} />,
      tag: 'HR BLITZ & GMAIL SYNC',
      title: 'DNS MX Finder + CRM Reply Watcher',
      desc: 'Finds verified HR emails and auto-scans Gmail replies into your 106+ application CRM pipeline.',
      accent: COLORS.cyan,
    },
    {
      delay: 85,
      icon: <Send size={26} color={COLORS.emeraldLight} />,
      tag: '24/7 CLOUD + TELEGRAM BOT',
      title: '@EdgeHire_Alert_Bot Commands',
      desc: '24/7 Apps Script monitors Greenhouse & Ashby boards and accepts two-way commands like /status or Gmail checks.',
      accent: COLORS.emeraldLight,
    },
  ];

  const voiceS = spring({
    frame: Math.max(0, frame - 120),
    fps,
    config: { damping: 14, stiffness: 115 },
  });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_SANS }}>
      <BackdropImage
        src="frames/frame3_agent.jpg"
        opacity={0.34}
        zoomFrom={1.1}
        zoomTo={1.02}
        blurPx={5}
        durationFrames={450}
      />
      <AbsoluteFill style={{ padding: '60px 96px', gap: 30 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
            textAlign: 'center',
          }}
        >
          <TopTag
            text="Outreach Automation · Voice Coaching · 24/7 Bot"
            icon={<Bot size={18} color={COLORS.emeraldLight} />}
          />
          <div
            style={{
              fontSize: 52,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              color: COLORS.text1,
            }}
          >
            Outreach, Reply Tracking &amp; Voice Rehearsal
          </div>
        </div>

        <div
          style={{
            flex: 1,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 24,
          }}
        >
          {cards.map((c, idx) => {
            const s = spring({
              frame: Math.max(0, frame - c.delay),
              fps,
              config: { damping: 14, stiffness: 115 },
            });
            return (
              <div
                key={idx}
                style={{
                  borderRadius: 24,
                  background: COLORS.card,
                  border: `1px solid ${COLORS.border}`,
                  padding: '28px 32px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  opacity: frame >= c.delay ? s : 0,
                  transform: `translateY(${interpolate(s, [0, 1], [26, 0])}px)`,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 14,
                        fontWeight: 700,
                        color: c.accent,
                      }}
                    >
                      {c.tag}
                    </span>
                    {c.icon}
                  </div>
                  <div style={{ fontSize: 28, fontWeight: 700, color: COLORS.text1 }}>
                    {c.title}
                  </div>
                  <div style={{ fontSize: 19, lineHeight: 1.48, color: COLORS.text3 }}>
                    {c.desc}
                  </div>
                </div>
              </div>
            );
          })}

          {/* 4th Card: Live Voice Mock Interview + Jarvis Mic */}
          <div
            style={{
              borderRadius: 24,
              background: COLORS.card,
              border: `1px solid ${COLORS.border}`,
              padding: '28px 32px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: frame >= 120 ? voiceS : 0,
              transform: `translateY(${interpolate(voiceS, [0, 1], [26, 0])}px)`,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 14,
                  fontWeight: 700,
                  color: COLORS.indigoLight,
                }}
              >
                JARVIS VOICE &amp; MOCK INTERVIEWER
              </span>
              <Mic size={26} color={COLORS.indigoLight} />
            </div>
            <div style={{ fontSize: 28, fontWeight: 700, color: COLORS.text1 }}>
              JD Interview Simulator &amp; Voice Cmds
            </div>
            <div
              style={{
                height: 64,
                display: 'flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              {bars.map((h, i) => (
                <div
                  key={i}
                  style={{
                    width: 8,
                    height: h,
                    borderRadius: 99,
                    background: `linear-gradient(180deg, ${COLORS.indigoLight}, ${COLORS.emerald})`,
                  }}
                />
              ))}
              <span
                style={{
                  marginLeft: 14,
                  fontFamily: FONT_MONO,
                  fontSize: 15,
                  color: COLORS.emeraldLight,
                }}
              >
                Ctrl+Shift+J · Whisper + Rubric Score
              </span>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* SCENE 7: 1-MINUTE QUR'AN HOPE & ISLAMIC EQ COMPANION (2340 - 2940 frames / 10s) */
const Scene7QuranHopeAndEq: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const barS = spring({
    frame: Math.max(0, frame - 20),
    fps,
    config: { damping: 14, stiffness: 110 },
  });
  const card1S = spring({
    frame: Math.max(0, frame - 75),
    fps,
    config: { damping: 14, stiffness: 115 },
  });
  const card2S = spring({
    frame: Math.max(0, frame - 120),
    fps,
    config: { damping: 14, stiffness: 115 },
  });

  const cycleSecondVerse = frame >= 310;

  return (
    <AbsoluteFill style={{ fontFamily: FONT_SANS }}>
      <BackdropImage
        src="frames/frame4_outro.jpg"
        opacity={0.58}
        zoomFrom={1.04}
        zoomTo={1.0}
        blurPx={3}
        durationFrames={600}
      />

      <AbsoluteFill style={{ padding: '64px 96px', gap: 32, justifyContent: 'space-between' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
            textAlign: 'center',
          }}
        >
          <TopTag
            emerald
            text="Faith · Grounding · Emotional Intelligence"
            icon={<HeartHandshake size={18} color={COLORS.emeraldLight} />}
          />
          <div
            style={{
              fontSize: 54,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              color: COLORS.text1,
            }}
          >
            Built to Keep Your Heart Grounded Through the Grind.
          </div>
        </div>

        {/* Exact EdgeHire 1-Minute Rotating Qur'an Hope Bar Showcase */}
        <div
          style={{
            borderRadius: 20,
            background: 'rgba(11, 20, 18, 0.9)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            padding: '24px 32px',
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 24,
            opacity: frame >= 20 ? barS : 0,
            transform: `scale(${interpolate(barS, [0, 1], [0.95, 1])})`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, flex: 1, minWidth: 0 }}>
            <span
              style={{
                padding: '7px 14px',
                borderRadius: 999,
                background: 'rgba(16,185,129,0.16)',
                border: '1px solid rgba(110,231,183,0.35)',
                fontFamily: FONT_MONO,
                fontSize: 16,
                fontWeight: 700,
                color: COLORS.emeraldLight,
                whiteSpace: 'nowrap',
              }}
            >
              {cycleSecondVerse ? "Qur'an 3:159" : "Qur'an 94:5–6"}
            </span>
            <span
              dir="rtl"
              style={{
                fontSize: 28,
                fontWeight: 700,
                color: '#ecfdf5',
                whiteSpace: 'nowrap',
              }}
            >
              {cycleSecondVerse
                ? 'فَإِذَا عَزَمْتَ فَتَوَكَّلْ عَلَى اللَّهِ'
                : 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا'}
            </span>
            <span
              style={{
                fontSize: 21,
                color: COLORS.text2,
                fontStyle: 'italic',
              }}
            >
              {cycleSecondVerse
                ? '“And when you have decided, then rely upon Allah.”'
                : '“For indeed, with hardship will be ease.”'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
            <div
              style={{
                padding: '8px 16px',
                borderRadius: 10,
                border: '1px solid rgba(16,185,129,0.45)',
                color: COLORS.emeraldLight,
                fontSize: 16,
                fontWeight: 600,
              }}
            >
              Reflect
            </div>
            <div
              style={{
                padding: '8px 16px',
                borderRadius: 10,
                background: 'rgba(255,255,255,0.06)',
                color: COLORS.text2,
                fontSize: 16,
                fontWeight: 600,
              }}
            >
              Next ↻ 1m
            </div>
          </div>
        </div>

        {/* Two Islamic EQ & Verified Guidance Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28 }}>
          <div
            style={{
              borderRadius: 24,
              background: COLORS.card,
              border: `1px solid ${COLORS.border}`,
              padding: '30px 34px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              opacity: frame >= 75 ? card1S : 0,
              transform: `translateY(${interpolate(card1S, [0, 1], [28, 0])}px)`,
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 15,
                color: COLORS.emeraldLight,
                fontWeight: 700,
              }}
            >
              1-MINUTE QUR&apos;AN HOPE STRIP
            </div>
            <div style={{ fontSize: 28, fontWeight: 700, color: COLORS.text1 }}>
              Verified Ayah Rotation &amp; Reflection
            </div>
            <div style={{ fontSize: 20, lineHeight: 1.5, color: COLORS.text3 }}>
              Every minute rotates a verified Qur&apos;anic verse on Tawakkul &amp; Rizq—with
              one-click reflection grounded in authentic references (never LLM-invented citations).
            </div>
          </div>

          <div
            style={{
              borderRadius: 24,
              background: COLORS.card,
              border: `1px solid ${COLORS.border}`,
              padding: '30px 34px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              opacity: frame >= 120 ? card2S : 0,
              transform: `translateY(${interpolate(card2S, [0, 1], [28, 0])}px)`,
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 15,
                color: COLORS.indigoLight,
                fontWeight: 700,
              }}
            >
              ISLAMIC &amp; EMOTIONAL INTELLIGENCE CHAT
            </div>
            <div style={{ fontSize: 28, fontWeight: 700, color: COLORS.text1 }}>
              Hope, Decision Clarity &amp; Istikharah Companion
            </div>
            <div style={{ fontSize: 20, lineHeight: 1.5, color: COLORS.text3 }}>
              Dedicated presets for self-doubt, career crossroads, and calm emotional clarity—combining
              compassionate guidance with practical next steps.
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* SCENE 8: FULL FEATURE WALL & CINEMATIC OUTRO (2940 - 3360 frames / 7s) */
const Scene8Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const heroS = spring({ frame, fps, config: { damping: 14, stiffness: 95 } });
  const wallS = spring({
    frame: Math.max(0, frame - 24),
    fps,
    config: { damping: 15, stiffness: 105 },
  });
  const ctaS = spring({
    frame: Math.max(0, frame - 55),
    fps,
    config: { damping: 15, stiffness: 110 },
  });

  const tags = [
    '6 Embedded Portals',
    'Hybrid-Vector RAG',
    'Ghost-Job Shield',
    'Shadow-DOM Autofill',
    'Visual Form Check',
    '1-Page PDF Auto-Fit',
    'Download Common PDF',
    'Week-1 Brief PDF',
    'LinkedIn DM + CV Attach',
    'Gmail Reply CRM',
    'Voice Mock Interview',
    '2-Way Telegram Bot',
    'Ctrl+K Command Palette',
    "1-Min Qur'an Hope & EQ",
  ];

  return (
    <AbsoluteFill style={{ fontFamily: FONT_SANS }}>
      <BackdropImage
        src="frames/frame4_outro.jpg"
        opacity={0.92}
        zoomFrom={1.0}
        zoomTo={1.08}
        durationFrames={420}
      />

      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          textAlign: 'center',
          padding: '0 100px 100px',
          gap: 24,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
            opacity: heroS,
            transform: `translateY(${interpolate(heroS, [0, 1], [26, 0])}px)`,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '9px 20px',
              borderRadius: 999,
              background: 'rgba(16,185,129,0.14)',
              border: '1px solid rgba(110,231,183,0.35)',
              fontFamily: FONT_MONO,
              fontSize: 16,
              color: COLORS.emeraldLight,
              fontWeight: 600,
            }}
          >
            <Sparkles size={16} />
            <span>ONE UNIFIED DESKTOP AGENT · 100% LOCAL PRIVACY</span>
          </div>

          <div
            style={{
              fontSize: 82,
              fontWeight: 800,
              letterSpacing: '-0.04em',
              color: COLORS.text1,
            }}
          >
            EdgeHire Copilot
          </div>
        </div>

        {/* Complete All-Features Pill Wall */}
        <div
          style={{
            maxWidth: 1220,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 10,
            opacity: wallS,
            transform: `translateY(${interpolate(wallS, [0, 1], [18, 0])}px)`,
          }}
        >
          {tags.map((t, idx) => (
            <span
              key={idx}
              style={{
                padding: '8px 16px',
                borderRadius: 999,
                background: 'rgba(15, 22, 34, 0.85)',
                border: '1px solid rgba(255,255,255,0.12)',
                fontFamily: FONT_MONO,
                fontSize: 15,
                color: idx === tags.length - 1 ? COLORS.emeraldLight : COLORS.text2,
                fontWeight: 600,
              }}
            >
              ✓ {t}
            </span>
          ))}
        </div>

        <div
          style={{
            display: 'flex',
            gap: 18,
            marginTop: 8,
            opacity: ctaS,
            transform: `translateY(${interpolate(ctaS, [0, 1], [22, 0])}px)`,
          }}
        >
          <div
            style={{
              padding: '15px 30px',
              borderRadius: 16,
              background: `linear-gradient(135deg, ${COLORS.indigo}, ${COLORS.emerald})`,
              color: '#ffffff',
              fontSize: 23,
              fontWeight: 700,
              boxShadow: '0 20px 50px rgba(99,102,241,0.38)',
            }}
          >
            mthawfeeq.com
          </div>
          <div
            style={{
              padding: '15px 28px',
              borderRadius: 16,
              background: COLORS.card,
              border: `1px solid ${COLORS.border}`,
              color: COLORS.text1,
              fontSize: 23,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <Terminal size={21} color={COLORS.indigoLight} />
            <span>Engineered by Mohamed Thawfeeq</span>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const EdgeHireLaunch: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg }}>
      <Sequence from={0} durationInFrames={270}>
        <Scene1Hook />
      </Sequence>
      <Sequence from={270} durationInFrames={210}>
        <Scene2Reveal />
      </Sequence>
      <Sequence from={480} durationInFrames={450}>
        <Scene3DiscoveryRadar />
      </Sequence>
      <Sequence from={930} durationInFrames={450}>
        <Scene4RagArchitecture />
      </Sequence>
      <Sequence from={1380} durationInFrames={510}>
        <Scene5AutofillAndPdf />
      </Sequence>
      <Sequence from={1890} durationInFrames={450}>
        <Scene6OutreachOpsVoice />
      </Sequence>
      <Sequence from={2340} durationInFrames={600}>
        <Scene7QuranHopeAndEq />
      </Sequence>
      <Sequence from={2940} durationInFrames={420}>
        <Scene8Outro />
      </Sequence>
      <SceneProgressBar />
    </AbsoluteFill>
  );
};
