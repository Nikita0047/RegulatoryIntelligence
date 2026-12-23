import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Activity, ShieldAlert, Calendar, FileText, 
  Search, Award, CheckCircle2, UserCheck,
  Send, Mic, MicOff, Volume2, VolumeX, ExternalLink, Sparkles, X, RefreshCw,
  Filter, ChevronDown, Tag
} from 'lucide-react';
import { motion } from 'framer-motion';

const parseCategories = (catStr) => {
  if (!catStr) return [];
  try {
    const parsed = JSON.parse(catStr);
    if (Array.isArray(parsed)) return parsed.map(c => String(c).trim()).filter(Boolean);
  } catch (e) {}
  return String(catStr).replace(/[\[\]"]/g, '').split(',').map(c => c.trim()).filter(Boolean);
};

function FilterDropdown({ label, value, options, onChange, displayMap }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const currentLabel = displayMap ? displayMap(value) : value;

  return (
    <div className="relative" ref={ref}>
      <label className="text-xs font-black text-stone-500 uppercase tracking-widest block mb-2">
        {label}
      </label>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between bg-stone-50 border border-stone-200 rounded-xl px-4 py-2.5 text-xs font-bold text-stone-800 hover:bg-white hover:border-amber-500 focus:outline-none focus:border-amber-600 transition-all"
      >
        <span className="truncate">{currentLabel}</span>
        <ChevronDown size={16} className={`text-amber-600 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute z-50 w-full mt-2 bg-white border border-stone-200 rounded-2xl shadow-xl max-h-72 overflow-y-auto p-2">
          {options.map((opt) => {
            const isSelected = opt === value;
            const optLabel = displayMap ? displayMap(opt) : opt;
            return (
              <div
                key={opt}
                onClick={() => { onChange(opt); setOpen(false); }}
                className={`px-3 py-2.5 rounded-xl cursor-pointer transition-colors text-sm font-semibold ${
                  isSelected
                    ? "bg-amber-50 border border-amber-200 text-amber-800"
                    : "text-stone-800 hover:bg-stone-50"
                }`}
              >
                {optLabel}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ExpertSummaries() {
  const navigate = useNavigate();
  const [updates, setUpdates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterAuthority, setFilterAuthority] = useState("All");
  const [filterTime, setFilterTime] = useState("All");
  const [filterTag, setFilterTag] = useState("All");
  const [selectedSummary, setSelectedSummary] = useState(null);

  // Multi-select for Save & Tag
  const [selectedIds, setSelectedIds] = useState([]);
  const [showTagModal, setShowTagModal] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [savingTags, setSavingTags] = useState(false);

  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState([]);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const recognitionRef = useRef(null);

  const fetchData = () => {
    setLoading(true);
    const token = localStorage.getItem('token');
    if (!token) { window.location.href = '/login'; return; }

    fetch('http://localhost:8001/api/expert-insights', {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(res => {
        if (res.status === 401) {
          localStorage.removeItem('token');
          window.location.href = '/login';
          throw new Error("Unauthorized");
        }
        return res.json();
      })
      .then(data => {
        if (Array.isArray(data)) {
          setUpdates(data);
          if (data.length > 0) setSelectedSummary(data[0]);
        }
        setError(null);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setError("Could not connect to the Production API on port 8001");
        setLoading(false);
      });
  };

  useEffect(() => { fetchData(); }, []);

  const categories = ["All", ...new Set(updates.flatMap(u => parseCategories(u.Categories)))].filter(Boolean);
  const authorities = ["All", ...new Set(updates.map(u => u.AuthorityName))].filter(Boolean);
  const allTags = ["All", ...new Set(updates.flatMap(u => Array.isArray(u.Tags) ? u.Tags : []))].filter(Boolean);
  const timeRanges = [
    { label: "All Time", value: "All" },
    { label: "Last 7 Days", value: "7" },
    { label: "Last 30 Days", value: "30" },
    { label: "Last 90 Days", value: "90" }
  ];

  const filteredSummaries = updates.filter(item => {
    const matchCategory = filterCategory === "All" || parseCategories(item.Categories).includes(filterCategory);
    const matchAuthority = filterAuthority === "All" || item.AuthorityName === filterAuthority;
    const matchTag = filterTag === "All" || (Array.isArray(item.Tags) && item.Tags.includes(filterTag));
    const matchSearch = (item.Headline || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
                        (item.AuthorityName || "").toLowerCase().includes(searchTerm.toLowerCase());

    let matchTime = true;
    if (filterTime !== "All") {
      const itemDate = new Date(item.CreatedAt);
      const now = new Date();
      const diffDays = Math.ceil(Math.abs(now - itemDate) / (1000 * 60 * 60 * 24));
      matchTime = diffDays <= parseInt(filterTime);
    }
    return matchCategory && matchAuthority && matchTag && matchSearch && matchTime;
  });

  useEffect(() => {
    if (filteredSummaries.length > 0 && (!selectedSummary || !filteredSummaries.find(s => s.RecordID === selectedSummary.RecordID))) {
      setSelectedSummary(filteredSummaries[0]);
    }
  }, [filterCategory, filterAuthority, filterTime, filterTag, searchTerm, updates]);

  useEffect(() => {
    if (!selectedSummary) return;
    setChatHistory([
      {
        sender: "ai",
        text: `Hello! I am your AI Expert Assistant for the ${selectedSummary.AuthorityName} document on "${selectedSummary.Headline}". Ask any question by typing or clicking the microphone icon.`
      }
    ]);
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
  }, [selectedSummary]);

  // Speech recognition setup unchanged
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.maxAlternatives = 1;

    rec.onstart = () => setIsListening(true);
    rec.onresult = (event) => {
      let finalTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalTranscript += transcript;
        else setChatInput(transcript);
      }
      if (finalTranscript) setChatInput(finalTranscript);
    };
    rec.onerror = (event) => {
      setIsListening(false);
      if (event.error === "not-allowed") alert("Microphone permission denied. Allow mic in browser site settings.");
      else if (event.error === "no-speech") alert("No speech detected. Please speak clearly.");
      else if (event.error === "audio-capture") alert("No microphone detected.");
      else if (event.error === "network") alert("Speech recognition network error.");
    };
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
  }, []);

  const toggleListening = () => {
    const rec = recognitionRef.current;
    if (!rec) return alert("Voice recognition available in Chrome/Edge on localhost/HTTPS.");
    if (isListening) { rec.stop(); setIsListening(false); return; }

    navigator.mediaDevices.getUserMedia({ audio: true })
      .then(() => { rec.start(); setIsListening(true); })
      .catch(() => alert("Microphone permission required."));
  };

  const speakText = (text) => {
    if (!window.speechSynthesis) return;
    if (isSpeaking) { window.speechSynthesis.cancel(); setIsSpeaking(false); return; }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!chatInput.trim() || !selectedSummary) return;

    const userQuestion = chatInput.trim();
    setChatInput("");
    setChatHistory(prev => [...prev, { sender: "user", text: userQuestion }]);
    setChatLoading(true);

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(
        `http://localhost:8001/api/expert-insights/${selectedSummary.RecordID}/ask`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ question: userQuestion })
        }
      );

      if (res.status === 401) {
        localStorage.removeItem('token');
        window.location.href = '/login';
        return;
      }

      const data = await res.json();
      setChatHistory(prev => [
        ...prev,
        { sender: "ai", text: data.answer || "No answer returned." }
      ]);
    } catch (err) {
      console.error("AI ask failed:", err);
      setChatHistory(prev => [
        ...prev,
        { sender: "ai", text: "Failed to get an answer from the expert assistant." }
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  // --- SAVE & TAG HANDLERS ---
  const toggleSelect = (recordId, e) => {
    e.stopPropagation();
    setSelectedIds(prev =>
      prev.includes(recordId)
        ? prev.filter(id => id !== recordId)
        : [...prev, recordId]
    );
  };

  const selectAllVisible = () => {
    if (selectedIds.length === filteredSummaries.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredSummaries.map(u => u.RecordID));
    }
  };

  const handleSaveTags = async () => {
    if (selectedIds.length === 0) {
      alert("Please select at least one insight to tag.");
      return;
    }

    const newTags = tagInput.split(",").map(t => t.trim()).filter(Boolean);
    if (newTags.length === 0) {
      alert("Please enter at least one tag.");
      return;
    }

    setSavingTags(true);
    try {
      const token = localStorage.getItem('token');

      const updatedTagsByRecord = {};
      for (const recordId of selectedIds) {
        const existing = updates.find(u => u.RecordID === recordId)?.Tags || [];
        const merged = Array.from(new Set([...existing, ...newTags]));

        const res = await fetch(
          `http://localhost:8001/api/expert-insights/${recordId}/tags`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ tags: merged })
          }
        );

        if (!res.ok) throw new Error(`Tag update failed for ${recordId}`);
        const data = await res.json();
        updatedTagsByRecord[recordId] = data.tags || merged;
      }

      setUpdates(prev =>
        prev.map(u =>
          updatedTagsByRecord[u.RecordID]
            ? { ...u, Tags: updatedTagsByRecord[u.RecordID] }
            : u
        )
      );

      if (selectedSummary && updatedTagsByRecord[selectedSummary.RecordID]) {
        setSelectedSummary({
          ...selectedSummary,
          Tags: updatedTagsByRecord[selectedSummary.RecordID]
        });
      }

      setShowTagModal(false);
      setTagInput("");
      setSelectedIds([]);
    } catch (err) {
      console.error("Save tags failed:", err);
      alert("Could not save tags. Check backend /tags endpoint.");
    } finally {
      setSavingTags(false);
    }
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-[#F4F2EE]">
      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }} className="text-amber-600">
        <Activity size={48} />
      </motion.div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F2EE] text-stone-800 font-sans relative pb-20">
      <div className="cyber-grid"></div>
      <div className="glow-orb orb-1"></div>
      <div className="glow-orb orb-2"></div>

      {/* Top Nav */}
      <nav className="bg-white/90 backdrop-blur-xl border-b border-stone-200 px-6 md:px-8 py-4 flex justify-between items-center sticky top-0 z-50 shadow-sm">
        <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate('/')}>
          <div className="bg-amber-600 p-2 rounded-xl text-white shadow-sm">
            <Activity size={22} />
          </div>
          <span className="text-xl md:text-2xl font-black tracking-tight text-stone-900">
            Cliniminds <span className="text-amber-600">Intel</span>
          </span>
        </div>

        <div className="hidden md:flex bg-stone-100 p-1.5 rounded-xl border border-stone-200 gap-1">
          <button onClick={() => navigate('/')} className="px-4 py-2 text-sm font-bold rounded-lg text-stone-600 hover:text-amber-700">Home</button>
          <button onClick={() => navigate('/comparison')} className="px-4 py-2 text-sm font-bold rounded-lg text-stone-600 hover:text-amber-700">MMMC</button>
          <button onClick={() => navigate('/expert-summaries')} className="px-4 py-2 text-sm font-bold rounded-lg bg-amber-600 text-white shadow-sm">Expert Insights</button>
          <button onClick={() => navigate('/contact')} className="px-4 py-2 text-sm font-bold rounded-lg text-stone-600 hover:text-amber-700">Contact Us</button>
        </div>

        <button 
          onClick={() => { localStorage.removeItem('token'); window.location.href = '/login'; }}
          className="text-sm font-bold text-orange-700 bg-orange-50 hover:bg-orange-100 px-4 py-2 rounded-xl border border-orange-200"
        >
          Log Out
        </button>
      </nav>

      <main className="max-w-[1500px] mx-auto px-4 md:px-8 pt-8 relative z-10">
        
        {/* Header */}
        <div className="mb-6 flex justify-between items-end">
          <div>
            <div className="flex items-center gap-2 text-xs font-black text-amber-700 uppercase tracking-widest mb-2">
              <Award size={16} /> Human-Curated + AI Verified Intelligence
            </div>
            <h1 className="text-4xl font-black text-stone-900 mb-2">
              Expert <span className="text-amber-600">Insights</span>
            </h1>
            <p className="text-stone-500">Deep 1–2 page AI-generated & expert-reviewed regulatory briefs with interactive AI Q&A.</p>
          </div>
          <button onClick={fetchData} className="flex items-center gap-2 text-xs font-bold text-amber-700 hover:text-amber-800">
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {/* Filter Bar */}
        <div className="bg-white border border-stone-200 rounded-3xl p-6 mb-8 shadow-sm relative z-30">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6">
            <div className="flex items-center gap-2">
              <Filter size={18} className="text-amber-600" />
              <h3 className="text-lg font-black text-stone-900 uppercase tracking-wide">Filter Insights</h3>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex bg-stone-100 p-1.5 rounded-xl border border-stone-200">
                {timeRanges.map(t => (
                  <button
                    key={t.value}
                    onClick={() => setFilterTime(t.value)}
                    className={`px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                      filterTime === t.value
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'text-stone-600 hover:text-amber-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* SAVE & TAG BUTTON */}
              <button
                type="button"
                onClick={() => setShowTagModal(true)}
                className="flex items-center gap-2 px-4 py-2.5 text-xs font-black text-white bg-amber-600 hover:bg-amber-500 rounded-xl shadow-sm transition-all"
              >
                <Tag size={15} />
                Save & Tag {selectedIds.length > 0 ? `(${selectedIds.length})` : ""}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* Search */}
            <div>
              <label className="text-xs font-black text-stone-500 uppercase tracking-widest block mb-2">Search</label>
              <div className="relative">
                <Search className="absolute left-3 top-3 text-stone-400" size={16} />
                <input 
                  type="text" 
                  placeholder="Headline or authority..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl py-2.5 pl-9 pr-3 text-xs font-bold text-stone-800 focus:bg-white focus:outline-none focus:border-amber-600"
                />
              </div>
            </div>

            <FilterDropdown
              label="Category"
              value={filterCategory}
              options={categories}
              onChange={setFilterCategory}
              displayMap={(v) => v === "All" ? "All Categories" : v}
            />

            <FilterDropdown
              label="Authority"
              value={filterAuthority}
              options={authorities}
              onChange={setFilterAuthority}
              displayMap={(v) => v === "All" ? "All Authorities" : v}
            />

            <FilterDropdown
              label="Tag"
              value={filterTag}
              options={allTags}
              onChange={setFilterTag}
              displayMap={(v) => v === "All" ? "All Tags" : v}
            />
          </div>

          {(searchTerm || filterCategory !== "All" || filterAuthority !== "All" || filterTime !== "All" || filterTag !== "All") && (
            <button
              onClick={() => { setSearchTerm(""); setFilterCategory("All"); setFilterAuthority("All"); setFilterTime("All"); setFilterTag("All"); }}
              className="mt-4 text-xs font-bold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 px-3 py-1.5 rounded-lg inline-flex items-center gap-1"
            >
              <X size={14} /> Reset Filters
            </button>
          )}
        </div>

        {error && (
          <div className="bg-orange-50 border border-orange-200 text-orange-800 p-4 rounded-xl mb-6 text-sm font-bold">
            {error}
          </div>
        )}

        {/* Split View */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left List */}
          <div className="lg:col-span-4 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-black text-stone-400 uppercase tracking-widest">Select Insight ({filteredSummaries.length})</h3>
              <button
                onClick={selectAllVisible}
                className="text-xs font-bold text-amber-700 hover:text-amber-800"
              >
                {selectedIds.length === filteredSummaries.length && filteredSummaries.length > 0 ? "Clear all" : "Select all"}
              </button>
            </div>

            {filteredSummaries.map((item) => {
              const isSelected = selectedSummary?.RecordID === item.RecordID;
              const isChecked = selectedIds.includes(item.RecordID);
              const catList = parseCategories(item.Categories);
              return (
                <motion.div
                  whileHover={{ scale: 1.01 }}
                  key={item.RecordID}
                  onClick={() => setSelectedSummary(item)}
                  className={`cursor-pointer p-5 rounded-2xl border transition-all ${
                    isSelected ? 'bg-amber-50 border-amber-500 shadow-sm' : 'bg-white border-stone-200 hover:border-amber-300'
                  }`}
                >
                  <div className="flex justify-between items-center mb-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => toggleSelect(item.RecordID, e)}
                        onClick={(e) => e.stopPropagation()}
                        className="w-4 h-4 accent-amber-600 cursor-pointer"
                      />
                      <span className="text-xs font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-200">{item.AuthorityName}</span>
                    </div>
                    <span className={`text-xs font-bold px-2 py-0.5 rounded ${
                      item.ImpactRating === 'High' ? 'bg-orange-100 text-orange-800' : 'bg-amber-100 text-amber-800'
                    }`}>{item.ImpactRating}</span>
                  </div>
                  <h4 className="text-sm font-bold text-stone-900 leading-snug mb-2">{item.Headline}</h4>
                  <div className="flex justify-between items-center text-xs text-stone-500 font-semibold">
                    <span>{catList[0] || "General"}</span>
                    <span>{new Date(item.CreatedAt).toLocaleDateString()}</span>
                  </div>
                  {item.Tags?.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {item.Tags.map(tag => (
                        <span key={tag} className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </motion.div>
              );
            })}
            {filteredSummaries.length === 0 && (
              <div className="p-6 text-center bg-white rounded-2xl border border-stone-200 text-stone-500 text-sm">No insights match these filters.</div>
            )}
          </div>

          {/* Right Detail */}
          <div className="lg:col-span-8 space-y-6">
            {selectedSummary ? (
              <>
                <motion.div key={selectedSummary.RecordID} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-white border border-stone-200 rounded-3xl p-6 md:p-8 shadow-sm">
                  <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-lg text-xs font-black">{selectedSummary.AuthorityName}</span>
                        <span className="bg-stone-100 text-stone-700 border border-stone-200 px-2.5 py-1 rounded-lg text-xs font-black">{selectedSummary.DocumentType}</span>
                      </div>
                      <h2 className="text-2xl font-black text-stone-900 leading-tight">{selectedSummary.Headline}</h2>
                    </div>

                    <button
                      onClick={() => speakText(selectedSummary.AISummary)}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-600 hover:text-white transition-all"
                    >
                      {isSpeaking ? <VolumeX size={16} /> : <Volume2 size={16} />}
                      {isSpeaking ? "Stop Audio" : "Listen Summary"}
                    </button>
                  </div>

                  {selectedSummary.Tags?.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-4">
                      {selectedSummary.Tags.map(tag => (
                        <span key={tag} className="text-xs font-bold text-amber-800 bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-lg">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="space-y-4 text-stone-700 text-sm leading-relaxed mb-6 whitespace-pre-line">
                    {selectedSummary.AISummary}
                    {"\n\n"}
                    <strong className="text-stone-900">Recommended Action:</strong>{" "}
                    {selectedSummary.RecommendedAction ||
                      selectedSummary.RawJSON?.ai?.recommended_action ||
                      selectedSummary.RawJSON?.ai?.action ||
                      "Review the official regulatory document for applicability to your product portfolio and update internal compliance SOPs accordingly."}
                  </div>

                  <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 mb-6">
                    <h4 className="text-xs font-black text-amber-800 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                      <CheckCircle2 size={14} /> Expert Review & Compliance Guidance
                    </h4>
                    <p className="text-stone-800 text-sm font-medium leading-relaxed">
                      This document has been reviewed against national/federal regulatory scope rules. Ensure regulatory affairs and quality teams assess applicability before the compliance deadline.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-stone-200">
                    <div className="flex items-center gap-2 text-xs text-stone-500 font-medium">
                      <UserCheck size={16} className="text-amber-600" />
                      Reviewed on <span className="font-bold text-stone-900">{new Date(selectedSummary.CreatedAt).toLocaleDateString()}</span>
                    </div>
                    <a
                      href={selectedSummary.SourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-amber-600 text-white text-xs font-black transition-all shadow-sm"
                    >
                      Official Authority Source <ExternalLink size={14} />
                    </a>
                  </div>
                </motion.div>

                {/* AI Chat Box */}
                <div className="bg-white border border-stone-200 rounded-3xl p-6 shadow-sm">
                  <div className="flex items-center gap-2 mb-4 border-b border-stone-100 pb-4">
                    <div className="bg-amber-100 p-2 rounded-xl text-amber-700 border border-amber-200">
                      <Sparkles size={18} />
                    </div>
                    <div>
                      <h3 className="text-sm font-black text-stone-900 uppercase tracking-wider">AI Expert Document Assistant</h3>
                      <p className="text-xs text-stone-500">Ask any doubt or question about this specific document using text or voice.</p>
                    </div>
                  </div>

                  <div className="space-y-3 max-h-60 overflow-y-auto pr-2 mb-4">
                    {chatHistory.map((msg, i) => (
                      <div key={i} className={`p-3.5 rounded-2xl text-sm leading-relaxed max-w-[90%] ${
                        msg.sender === 'user' 
                          ? 'bg-amber-600 text-white ml-auto rounded-br-none font-medium' 
                          : 'bg-stone-50 border border-stone-200 text-stone-800 mr-auto rounded-bl-none'
                      }`}>
                        <div className="flex items-start justify-between gap-3">
                          <p>{msg.text}</p>
                          {msg.sender === 'ai' && (
                            <button onClick={() => speakText(msg.text)} className="text-amber-600 hover:text-amber-800 shrink-0 mt-1">
                              <Volume2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {chatLoading && (
                      <div className="text-xs text-amber-700 font-bold animate-pulse">AI Expert is analyzing...</div>
                    )}
                  </div>

                  <form onSubmit={handleSendMessage} className="flex gap-2">
                    <button
                      type="button"
                      onClick={toggleListening}
                      title={isListening ? "Stop listening" : "Start voice input"}
                      className={`p-3 rounded-xl border transition-all ${
                        isListening ? 'bg-orange-600 text-white border-orange-500 animate-pulse' : 'bg-stone-50 text-amber-700 border-stone-200 hover:border-amber-500'
                      }`}
                    >
                      {isListening ? <MicOff size={18} /> : <Mic size={18} />}
                    </button>
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Ask about timelines, compliance requirements..."
                      className="flex-1 bg-stone-50 border border-stone-200 rounded-xl px-4 py-3 text-sm text-stone-900 focus:bg-white focus:outline-none focus:border-amber-600"
                    />
                    <button type="submit" className="px-5 py-3 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl transition-all flex items-center gap-2">
                      <Send size={16} />
                    </button>
                  </form>
                </div>
              </>
            ) : (
              <div className="bg-white border border-stone-200 rounded-3xl p-16 text-center text-stone-500">
                No expert summary selected.
              </div>
            )}
          </div>
        </div>

      </main>

      {/* SAVE & TAG MODAL */}
      {showTagModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-3xl p-6 md:p-8 w-full max-w-md shadow-2xl">
            <div className="flex items-center gap-2 mb-4">
              <div className="bg-amber-100 p-2 rounded-xl text-amber-700 border border-amber-200">
                <Tag size={18} />
              </div>
              <div>
                <h3 className="text-lg font-black text-stone-900">Save & Tag Insights</h3>
                <p className="text-xs text-stone-500">{selectedIds.length} insight(s) selected</p>
              </div>
            </div>

            <label className="text-xs font-black text-stone-500 uppercase tracking-widest block mb-2">
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="e.g., high-priority, vaccines, follow-up"
              className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3 text-sm text-stone-900 focus:bg-white focus:outline-none focus:border-amber-600 mb-4"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setShowTagModal(false); setTagInput(""); }}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-stone-600 bg-stone-100 hover:bg-stone-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingTags}
                onClick={handleSaveTags}
                className="px-5 py-2.5 rounded-xl text-xs font-black text-white bg-amber-600 hover:bg-amber-500 disabled:opacity-50 shadow-sm"
              >
                {savingTags ? "Saving..." : "Save Tags"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}