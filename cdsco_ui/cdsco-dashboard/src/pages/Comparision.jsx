import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Activity, ArrowLeft, ShieldAlert, Calendar, CheckCircle2, 
  RefreshCw, ExternalLink, FileText, Sparkles, Filter, X 
} from 'lucide-react';
import { motion } from 'framer-motion';

// Map Authorities to Regions
const AUTHORITY_REGION = {
  "US FDA": "North America",
  "Health Canada": "North America",
  "EMA": "Europe",
  "UK MHRA": "Europe",
  "CDSCO": "Asia",
  "TGA": "Oceania",
  "PMDA": "Asia",
  "WHO Prequalification": "Global"
};
const ALL_AUTHORITIES = Object.keys(AUTHORITY_REGION);
const ALL_REGIONS = [...new Set(Object.values(AUTHORITY_REGION))];

const getCategories = (categories) => {
  if (Array.isArray(categories)) {
    return categories
      .filter(category => typeof category === 'string')
      .map(category => category.trim())
      .filter(Boolean);
  }

  if (typeof categories !== 'string' || !categories.trim()) return [];

  const value = categories.trim();
  if (value.startsWith('[') && value.endsWith(']')) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(category => typeof category === 'string')
          .map(category => category.trim())
          .filter(Boolean);
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }

  return value
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map(category => category.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
};

export default function Comparison() {
  const navigate = useNavigate();
  const [updates, setUpdates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // --- FILTER STATES ---
  const [selectedCategories, setSelectedCategories] = useState(["Biotechnology"]);
  const [selectedDocTypes, setSelectedDocTypes] = useState([]); // empty = all types
  const [selectedRegions, setSelectedRegions] = useState([]); // empty = all regions
  const [selectedAuthorities, setSelectedAuthorities] = useState([]); // empty = all authorities
  const [dateFilter, setDateFilter] = useState("All"); // All, 7, 30, 90

  const fetchData = () => {
    setLoading(true);
    const token = localStorage.getItem('token');
    if (!token) {
      window.location.href = '/login';
      return;
    }

    // PRODUCTION API ON PORT 8001 (Change to 8002 for demo)
    fetch('http://localhost:8001/api/updates', {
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
        if (Array.isArray(data)) setUpdates(data);
        setError(null);
        setLoading(false);
      })
      .catch(err => { 
        console.error(err); 
        setError("Could not connect to the API on port 8001");
        setLoading(false); 
      });
  };

  useEffect(() => {
    fetchData();
  }, []);

  // --- EXTRACT ALL DYNAMIC OPTIONS FROM DB ---
  const allCategories = [...new Set(
    updates.flatMap(u => getCategories(u.Categories))
  )].filter(Boolean);

  const allDocTypes = [...new Set(
    updates.map(u => u.DocumentType).filter(Boolean)
  )];

  const toggleItem = (item, list, setList) => {
    if (list.includes(item)) setList(list.filter(i => i !== item));
    else setList([...list, item]);
  };

  const clearAllFilters = () => {
    setSelectedCategories([]);
    setSelectedDocTypes([]);
    setSelectedRegions([]);
    setSelectedAuthorities([]);
    setDateFilter("All");
  };

  // --- APPLY FILTERS TO DATA ---
  const filteredUpdates = updates.filter(u => {
    // 1. Category Filter (must match at least one selected category if any selected)
    if (selectedCategories.length > 0) {
      const uCats = getCategories(u.Categories);
      if (!selectedCategories.some(cat => uCats.includes(cat))) return false;
    }

    // 2. Document Type Filter
    if (selectedDocTypes.length > 0 && !selectedDocTypes.includes(u.DocumentType)) return false;

    // 3. Region Filter
    if (selectedRegions.length > 0) {
      const region = AUTHORITY_REGION[u.AuthorityName];
      if (!selectedRegions.includes(region)) return false;
    }

    // 4. Authority Filter
    if (selectedAuthorities.length > 0 && !selectedAuthorities.includes(u.AuthorityName)) return false;

    // 5. Date Filter
    if (dateFilter !== "All") {
      const docDate = new Date(u.CreatedAt);
      const now = new Date();
      const diffDays = Math.ceil(Math.abs(now - docDate) / (1000 * 60 * 60 * 24));
      if (diffDays > parseInt(dateFilter)) return false;
    }

    return true;
  });

  // Determine which authorities to show as columns
  const columnsToShow = selectedAuthorities.length > 0 
    ? selectedAuthorities 
    : (selectedRegions.length > 0 
        ? ALL_AUTHORITIES.filter(a => selectedRegions.includes(AUTHORITY_REGION[a])) 
        : ALL_AUTHORITIES);

  // Build the matrix: Authority -> Latest matching Update
  const matrix = {};
  columnsToShow.forEach(auth => {
    const authUpdates = filteredUpdates.filter(u => u.AuthorityName === auth);
    authUpdates.sort((a, b) => new Date(b.CreatedAt) - new Date(a.CreatedAt));
    matrix[auth] = authUpdates[0] || null;
  });

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-[#050505]">
      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }} className="text-blue-500">
        <Activity size={48} />
      </motion.div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#050505] text-slate-200 font-sans relative pb-20">
      <div className="cyber-grid"></div>
      <div className="glow-orb orb-1"></div>
      <div className="glow-orb orb-2"></div>

      {/* Top Nav */}
      <nav className="bg-[#050505]/80 backdrop-blur-xl border-b border-blue-900/30 px-6 md:px-8 py-4 flex justify-between items-center sticky top-0 z-50">
        <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate('/')}>
          <div className="bg-blue-600/20 p-2 rounded-xl text-blue-500 border border-blue-500/30 shadow-[0_0_15px_rgba(59,130,246,0.3)]">
            <Activity size={22} />
          </div>
          <span className="text-xl md:text-2xl font-black tracking-tight text-white">Cliniminds <span className="text-blue-500">Intel</span></span>
        </div>

        <div className="hidden md:flex bg-[#0a0a0a] p-1.5 rounded-xl border border-blue-900/30 gap-1">
          <button onClick={() => navigate('/')} className="px-5 py-2 text-sm font-bold rounded-lg transition-all text-slate-500 hover:text-blue-400">Home</button>
          <button onClick={() => navigate('/comparison')} className="px-5 py-2 text-sm font-bold rounded-lg transition-all bg-blue-600 text-white shadow-[0_0_15px_rgba(37,99,235,0.4)]">MMMC</button>
          <button onClick={() => navigate('/expert-summaries')} className="px-4 py-2 text-sm font-bold rounded-lg transition-all text-stone-600 hover:text-amber-700">
              Expert Insights
            </button>
          <button onClick={() => navigate('/contact')} className="px-5 py-2 text-sm font-bold rounded-lg transition-all text-slate-500 hover:text-blue-400">Contact Us</button>

        </div>

        <button onClick={fetchData} className="flex items-center gap-2 text-sm font-bold text-blue-400 hover:text-blue-300 transition-colors">
          <RefreshCw size={16} /> Refresh
        </button>
      </nav>

      <main className="max-w-[1600px] mx-auto px-4 md:px-8 pt-8 relative z-10">
        
        {/* Header */}
        <div className="mb-6 flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
          <div>
            <button onClick={() => navigate('/')} className="flex items-center gap-2 text-sm font-bold text-blue-400 hover:text-blue-300 mb-4">
              <ArrowLeft size={16} /> Back to Dashboard
            </button>
            <h1 className="text-4xl font-black text-white">Multi Market Matrix <span className="text-blue-500">Comparison</span></h1>
            <p className="text-slate-400 mt-2">Configure a mix of categories, document types, dates, and regions to compare authorities side-by-side.</p>
          </div>
        </div>

        {/* --- ADVANCED FILTER PANEL --- */}
        <div className="bg-[#111111]/80 backdrop-blur-xl border border-blue-900/30 rounded-3xl p-6 mb-8 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-6">
            <div className="flex items-center gap-2">
              <Filter size={20} className="text-blue-500" />
              <h2 className="text-lg font-black text-white uppercase tracking-wide">Matrix Filters</h2>
            </div>
            <button onClick={clearAllFilters} className="text-xs font-bold text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1">
              <X size={14} /> Clear All
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-6">
            
            {/* 1. Categories Multi-select */}
            <div>
              <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-3">Categories (Multi)</label>
              <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto custom-scrollbar pr-1">
                {allCategories.map(cat => (
                  <button
                    key={cat}
                    onClick={() => toggleItem(cat, selectedCategories, setSelectedCategories)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                      selectedCategories.includes(cat)
                        ? 'bg-blue-600 text-white border-blue-400 shadow-[0_0_10px_rgba(37,99,235,0.4)]'
                        : 'bg-[#0a0a0a] text-slate-400 border-slate-800 hover:border-blue-500/40'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Document Type Multi-select */}
            <div>
              <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-3">Document Type</label>
              <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto custom-scrollbar pr-1">
                {allDocTypes.map(type => (
                  <button
                    key={type}
                    onClick={() => toggleItem(type, selectedDocTypes, setSelectedDocTypes)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                      selectedDocTypes.includes(type)
                        ? 'bg-blue-600 text-white border-blue-400 shadow-[0_0_10px_rgba(37,99,235,0.4)]'
                        : 'bg-[#0a0a0a] text-slate-400 border-slate-800 hover:border-blue-500/40'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Region Multi-select */}
            <div>
              <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-3">Region</label>
              <div className="flex flex-wrap gap-2">
                {ALL_REGIONS.map(reg => (
                  <button
                    key={reg}
                    onClick={() => toggleItem(reg, selectedRegions, setSelectedRegions)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all border ${
                      selectedRegions.includes(reg)
                        ? 'bg-emerald-600 text-white border-emerald-400'
                        : 'bg-[#0a0a0a] text-slate-400 border-slate-800 hover:border-emerald-500/40'
                    }`}
                  >
                    {reg}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Authority Multi-select */}
            <div>
              <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-3">Authority</label>
              <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto custom-scrollbar pr-1">
                {ALL_AUTHORITIES.map(auth => (
                  <button
                    key={auth}
                    onClick={() => toggleItem(auth, selectedAuthorities, setSelectedAuthorities)}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all border ${
                      selectedAuthorities.includes(auth)
                        ? 'bg-purple-600 text-white border-purple-400'
                        : 'bg-[#0a0a0a] text-slate-500 border-slate-800 hover:border-purple-500/40'
                    }`}
                  >
                    {auth}
                  </button>
                ))}
              </div>
            </div>

            {/* 5. Date Filter */}
            <div>
              <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-3">Date Range</label>
              <div className="flex flex-col gap-2">
                {[
                  { label: "All Time", value: "All" },
                  { label: "Last 7 Days", value: "7" },
                  { label: "Last 30 Days", value: "30" },
                  { label: "Last 90 Days", value: "90" }
                ].map(d => (
                  <button
                    key={d.value}
                    onClick={() => setDateFilter(d.value)}
                    className={`w-full text-left px-4 py-2 rounded-xl text-xs font-bold transition-all border flex items-center justify-between ${
                      dateFilter === d.value
                        ? 'bg-blue-600 text-white border-blue-400 shadow-[0_0_10px_rgba(37,99,235,0.3)]'
                        : 'bg-[#0a0a0a] text-slate-400 border-slate-800 hover:border-blue-500/30'
                    }`}
                  >
                    {d.label}
                    {dateFilter === d.value && <CheckCircle2 size={14} />}
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* Active Filter Summary */}
          <div className="mt-6 pt-4 border-t border-slate-800/70 flex flex-wrap gap-2 items-center text-xs font-bold text-slate-400">
            <span>Showing columns for:</span>
            {columnsToShow.map(auth => (
              <span key={auth} className="bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2 py-0.5 rounded">{auth}</span>
            ))}
            <span className="ml-auto text-slate-500">
              Matched Docs: <span className="text-white">{filteredUpdates.length}</span>
            </span>
          </div>
        </div>

        {/* --- MATRIX TABLE --- */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="bg-[#0a0a0a]/80 backdrop-blur-md rounded-3xl border border-blue-900/30 shadow-xl overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse min-w-[1200px]">
              
              <thead>
                <tr className="border-b border-slate-800 bg-[#050505]/90">
                  <th className="p-5 text-xs font-black text-slate-400 uppercase tracking-widest w-60 border-r border-slate-800 sticky left-0 bg-[#050505] z-20">
                    Regulatory Attribute
                  </th>
                  {columnsToShow.map(auth => {
                    const hasData = matrix[auth] !== null;
                    return (
                      <th key={auth} className="p-5 border-r border-slate-800 last:border-r-0 min-w-[260px] align-top">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-black text-blue-400 tracking-wider uppercase">{auth}</span>
                          <span className={`w-2 h-2 rounded-full ${hasData ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-slate-700'}`}></span>
                        </div>
                        <span className="text-xs font-medium text-slate-500">
                          {hasData ? "Matched Intelligence" : "No Matching Doc"}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-800/70">
                
                {/* Headline */}
                <tr className="hover:bg-blue-950/10 transition-colors">
                  <td className="p-5 font-bold text-slate-300 text-sm border-r border-slate-800 sticky left-0 bg-[#0a0a0a] z-10 flex items-center gap-2">
                    <FileText size={16} className="text-blue-500" /> Latest Headline
                  </td>
                  {columnsToShow.map(auth => {
                    const doc = matrix[auth];
                    return (
                      <td key={auth} className="p-5 border-r border-slate-800 last:border-r-0 align-top">
                        {doc ? (
                          <div className="font-bold text-white text-sm leading-snug">{doc.Headline}</div>
                        ) : (
                          <span className="text-slate-600 italic text-xs">— No match —</span>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* Type & Date */}
                <tr className="hover:bg-blue-950/10 transition-colors">
                  <td className="p-5 font-bold text-slate-300 text-sm border-r border-slate-800 sticky left-0 bg-[#0a0a0a] z-10">
                    Document Type & Date
                  </td>
                  {columnsToShow.map(auth => {
                    const doc = matrix[auth];
                    return (
                      <td key={auth} className="p-5 border-r border-slate-800 last:border-r-0 align-top">
                        {doc ? (
                          <div className="space-y-2">
                            <span className="text-xs font-black text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-md inline-flex items-center gap-1">
                              <CheckCircle2 size={12} /> {doc.DocumentType || "Notice"}
                            </span>
                            <div className="text-xs text-slate-400">
                              Published: <span className="font-bold text-slate-200">{new Date(doc.CreatedAt).toLocaleDateString()}</span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* AI Summary */}
                <tr className="hover:bg-blue-950/10 transition-colors">
                  <td className="p-5 font-bold text-slate-300 text-sm border-r border-slate-800 sticky left-0 bg-[#0a0a0a] z-10">
                    <div className="flex items-center gap-2">
                      <Sparkles size={16} className="text-blue-500" /> AI Summary
                    </div>
                  </td>
                  {columnsToShow.map(auth => {
                    const doc = matrix[auth];
                    return (
                      <td key={auth} className="p-5 border-r border-slate-800 last:border-r-0 align-top">
                        {doc ? (
                          <p className="text-xs text-slate-400 leading-relaxed">{doc.AISummary}</p>
                        ) : (
                          <span className="text-slate-600 italic text-xs">No summary</span>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* Impact */}
                <tr className="hover:bg-blue-950/10 transition-colors">
                  <td className="p-5 font-bold text-slate-300 text-sm border-r border-slate-800 sticky left-0 bg-[#0a0a0a] z-10">
                    Impact Rating
                  </td>
                  {columnsToShow.map(auth => {
                    const doc = matrix[auth];
                    return (
                      <td key={auth} className="p-5 border-r border-slate-800 last:border-r-0 align-top">
                        {doc ? (
                          <span className={`px-3 py-1 rounded-full text-xs font-black uppercase inline-flex items-center gap-1 ${
                            doc.ImpactRating === 'High' ? 'bg-red-500/10 text-red-400 border border-red-500/20' :
                            doc.ImpactRating === 'Medium' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' :
                            'bg-green-500/10 text-green-400 border border-green-500/20'
                          }`}>
                            {doc.ImpactRating === 'High' && <ShieldAlert size={12}/>}
                            {doc.ImpactRating || "Info"}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* Recommended Action */}
                <tr className="hover:bg-blue-950/10 transition-colors">
                  <td className="p-5 font-bold text-slate-300 text-sm border-r border-slate-800 sticky left-0 bg-[#0a0a0a] z-10">
                    Recommended Action
                  </td>
                  {columnsToShow.map(auth => {
                    const doc = matrix[auth];
                    const action = doc?.RawJSON?.ai?.recommended_action || doc?.RawJSON?.ai?.action || "Review compliance impact.";
                    return (
                      <td key={auth} className="p-5 border-r border-slate-800 last:border-r-0 align-top">
                        {doc ? (
                          <p className="text-xs font-semibold text-blue-200 bg-blue-950/30 border border-blue-900/40 p-3 rounded-xl leading-relaxed">
                            {action}
                          </p>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* Source Link */}
                <tr className="hover:bg-blue-950/10 transition-colors">
                  <td className="p-5 font-bold text-slate-300 text-sm border-r border-slate-800 sticky left-0 bg-[#0a0a0a] z-10">
                    Source Document
                  </td>
                  {columnsToShow.map(auth => {
                    const doc = matrix[auth];
                    return (
                      <td key={auth} className="p-5 border-r border-slate-800 last:border-r-0 align-top">
                        {doc && doc.SourceUrl ? (
                          <a 
                            href={doc.SourceUrl} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-400 hover:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 px-3 py-1.5 rounded-lg border border-blue-500/20 transition-colors"
                          >
                            View Source <ExternalLink size={12} />
                          </a>
                        ) : (
                          <span className="text-slate-600 text-xs">No link</span>
                        )}
                      </td>
                    );
                  })}
                </tr>

              </tbody>
            </table>
          </div>
        </motion.div>

      </main>
    </div>
  );
}