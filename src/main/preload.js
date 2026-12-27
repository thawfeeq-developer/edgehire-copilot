const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('copilotAPI', {
  aiHealth: () => ipcRenderer.invoke('ai:health'),
  ragSync: (force = false) => ipcRenderer.invoke('rag:sync', force),
  ragStatus: () => ipcRenderer.invoke('rag:status'),
  ragRetrieve: (query, topK = 4) => ipcRenderer.invoke('rag:retrieve', query, topK),
  analyzeJob: (jobData, options = {}) => ipcRenderer.invoke('ai:analyzeJob', jobData, options),
  mockInterviewStep: (payload, options = {}) => ipcRenderer.invoke('ai:mockInterviewStep', { payload, options }),
  pullOllamaModel: (modelName) => ipcRenderer.invoke('ai:pullOllamaModel', modelName),
  onPullProgress: (cb) => {
    const listener = (_, prog) => cb(prog);
    ipcRenderer.on('ai:pullProgress', listener);
    return () => ipcRenderer.removeListener('ai:pullProgress', listener);
  },
  draftFormAnswers: (payload) => ipcRenderer.invoke('ai:draftFormAnswers', payload),
  draftOutreach: (payload) => ipcRenderer.invoke('ai:draftOutreach', payload),
  draftLinkedInDm: (payload) => ipcRenderer.invoke('ai:draftLinkedInDm', payload),
  chatStream: (payload) => ipcRenderer.invoke('ai:chatStream', payload),
  cancelChat: (requestId) => ipcRenderer.invoke('ai:cancelChat', requestId),
  onChatChunk: (cb) => {
    const listener = (_, data) => cb(data);
    ipcRenderer.on('ai:chatChunk', listener);
    return () => ipcRenderer.removeListener('ai:chatChunk', listener);
  },
  onOpenTabUrl: (cb) => {
    const listener = (_, url) => cb(url);
    ipcRenderer.on('portal:openTabUrl', listener);
    return () => ipcRenderer.removeListener('portal:openTabUrl', listener);
  },
  attachResumeFile: (webContentsId, filePath) => ipcRenderer.invoke('portal:attachResume', { webContentsId, filePath }),
  visualInspectForm: (webContentsId, questionHint = '', options = {}) => ipcRenderer.invoke('portal:visualInspectForm', { webContentsId, questionHint, options }),
  evalFrames: (webContentsId, code) => ipcRenderer.invoke('portal:evalFrames', { webContentsId, code }),
  openExternal: (url) => ipcRenderer.invoke('portal:openExternal', url),
  copyClipboard: (text) => ipcRenderer.invoke('clipboard:write', text),
  saveDomDiagnostic: (jsonText) => ipcRenderer.invoke('debug:saveDomDiagnostic', jsonText),
  savePhaseDebug: (phase, data) => ipcRenderer.invoke('debug:savePhaseReport', { phase, data }),
  getProfile: () => ipcRenderer.invoke('store:getProfile'),
  saveProfile: (profile) => ipcRenderer.invoke('store:saveProfile', profile),
  getApplications: () => ipcRenderer.invoke('store:getApplications'),
  upsertApplication: (entry) => ipcRenderer.invoke('store:upsertApplication', entry),
  deleteApplication: (id) => ipcRenderer.invoke('store:deleteApplication', id),
  getJobsQueue: () => ipcRenderer.invoke('store:getJobsQueue'),
  saveJobsQueue: (jobs) => ipcRenderer.invoke('store:saveJobsQueue', jobs),
  mergeScannedJobs: (items) => ipcRenderer.invoke('store:mergeScannedJobs', items),
  ingestDigest: (rawText) => ipcRenderer.invoke('digest:ingest', rawText),
  discoverJobs: (queryText = '', options = {}) => ipcRenderer.invoke('ai:discoverJobs', queryText, options),
  scorePortalJobs: (items = [], options = {}) => ipcRenderer.invoke('ai:scorePortalJobs', items, options),
  recordJobFeedback: (payload) => ipcRenderer.invoke('store:recordJobFeedback', payload),
  getJobFeedback: () => ipcRenderer.invoke('store:getJobFeedback'),
  getFormMemory: () => ipcRenderer.invoke('store:getFormMemory'),
  saveFormMemoryEntry: (payload) => ipcRenderer.invoke('store:upsertFormMemoryEntry', payload),
  deleteFormMemoryEntry: (key) => ipcRenderer.invoke('store:deleteFormMemoryEntry', key),
  postApplyCoach: (payload) => ipcRenderer.invoke('ai:postApplyCoach', payload),
  findHrEmail: (payload) => ipcRenderer.invoke('outreach:findHrEmail', payload),
  checkFormMistakes: (payload) => ipcRenderer.invoke('ai:checkFormMistakes', payload),
  draftGmailEmail: (payload) => ipcRenderer.invoke('ai:draftGmailEmail', payload),
  companyXRay: (payload) => ipcRenderer.invoke('ai:companyXRay', payload),
  ambientWhisper: (payload) => ipcRenderer.invoke('ai:ambientWhisper', payload),
  strictCritique: (payload) => ipcRenderer.invoke('ai:strictCritique', payload),
  runMorningMission: (options = {}) => ipcRenderer.invoke('ai:runMorningMission', options),
  getChatHistory: () => ipcRenderer.invoke('store:getChatHistory'),
  saveChatHistory: (msgs) => ipcRenderer.invoke('store:saveChatHistory', msgs),
  getPersonalChatHistory: () => ipcRenderer.invoke('store:getPersonalChatHistory'),
  savePersonalChatHistory: (msgs) => ipcRenderer.invoke('store:savePersonalChatHistory', msgs),
  getMorningBriefing: () => ipcRenderer.invoke('store:morningBriefing'),
  getOutcomeInsights: () => ipcRenderer.invoke('ai:getOutcomeInsights'),
  agentThinkNextMove: (payload = {}) => ipcRenderer.invoke('ai:agentThinkNextMove', payload),
  planGoalStep: (payload = {}) => ipcRenderer.invoke('ai:planGoalStep', payload),
  tailorResume: (payload) => ipcRenderer.invoke('ai:tailorResume', payload),
  renderResumeHtml: (profileInput, opts = {}) => ipcRenderer.invoke('resume:renderHtml', profileInput, opts),
  exportResumePdf: (payload) => ipcRenderer.invoke('resume:exportPdf', payload),
  downloadCommonResume: (opts = {}) => ipcRenderer.invoke('resume:downloadCommon', opts),
  generateSolutionBrief: (payload) => ipcRenderer.invoke('ai:generateSolutionBrief', payload),
  sendTelegramAlert: (payload) => ipcRenderer.invoke('telegram:sendAlert', payload),
  flushTelegramAlerts: () => ipcRenderer.invoke('telegram:flushAlerts'),
  onTelegramGmailScanRequest: (cb) => {
    const listener = (_, reqId) => cb(reqId);
    ipcRenderer.on('telegram:runGmailScan', listener);
    return () => ipcRenderer.removeListener('telegram:runGmailScan', listener);
  },
  reportTelegramGmailScanResult: (payload) => ipcRenderer.send('telegram:gmailScanResult', payload),
  showResumeFile: (filePath) => ipcRenderer.invoke('resume:showFile', filePath),
  openResumePdf: (filePath) => ipcRenderer.invoke('resume:openPdf', filePath),
  listGeneratedPdfs: () => ipcRenderer.invoke('resume:listGenerated'),
  setActivePdf: (filePath) => ipcRenderer.invoke('resume:setActivePdf', filePath),
  getTelemetry: () => ipcRenderer.invoke('ai:telemetry'),
  getTavilyUsage: () => ipcRenderer.invoke('webIntel:usage'),
  runAiEval: (opts = {}) => ipcRenderer.invoke('ai:runEval', opts),
  getLastEval: () => ipcRenderer.invoke('ai:getLastEval'),
  playwrightStatus: () => ipcRenderer.invoke('portal:playwrightStatus'),
  playwrightAssist: (payload) => ipcRenderer.invoke('portal:playwrightAssist', payload),
  ttsPreload: () => ipcRenderer.invoke('tts:preload'),
  ttsSpeak: (payload) => ipcRenderer.invoke('tts:speak', payload),
  voiceStatus: () => ipcRenderer.invoke('voice:status'),
  voiceValidateSample: (payload) => ipcRenderer.invoke('voice:validateSample', payload),
  voiceEnroll: (payload) => ipcRenderer.invoke('voice:enroll', payload),
  voiceClear: () => ipcRenderer.invoke('voice:clear'),
  voiceProcessAudio: (payload) => ipcRenderer.invoke('voice:processAudio', payload),
  planVoiceActions: (payload) => ipcRenderer.invoke('voice:planActions', payload)
});
