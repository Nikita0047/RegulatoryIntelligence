import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Activity, ArrowLeft, ShieldAlert, Calendar, CheckCircle2, Globe, RefreshCw
} from 'lucide-react';
import { motion } from 'framer-motion';

// Define the main Authorities we want as columns in our comparison matrix
const AUTHORITY_COLUMNS = [
  "US FDA", "EMA", "UK MHRA", "CDSCO", "TGA", "PMDA", "WHO Prequalification"
];

export default function Comparison() {
  const navigate = useNavigate();
  const [updates, setUpdates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState("Biotechnology");

  const fetchData = () => {
    setLoading(true);
    const token = localStorage.getItem('token');
    if (!token) {
      window.location.href = '/login';
      return;
    }

    // REAL PRODUCTION API ON PORT 8001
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
        setError("Could not connect to the Production API on port 8001");
        setLoading(false); 
      });
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Extract all unique categories dynamically from the real DB
  const allCategories = [...new Set(
    updates.flatMap(u => u.Categories ? u.Categories.split(', ').map(c => c.trim()) : [])
  )].filter(Boolean);

  // Fallback to default if DB is empty
  const categoriesToShow = allCategories.length > 0 ? allCategories : ["Biotechnology", "GMP", "Clinical Trials"];

  // Filter real updates by the selected category
  const categoryUpdates = updates.filter(u => 
    u.Categories && u.Categories.includes(selectedCategory)
  );

  // Build the matrix: { Authority -> latest Update object }
  const matrix = {};
  AUTHORITY_COLUMNS.forEach(auth => {
    const authUpdates = categoryUpdates.filter(u => u.AuthorityName === auth);
    // Sort by CreatedAt descending to get the latest
    authUpdates.sort((a, b) => new Date(b.CreatedAt) - new Date(a.CreatedAt));
    matrix[auth] = authUpdates[0] || null; // Keep only the latest update per authority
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
          <button onClick={() => navigate('/comparison')} className="px-5 py-2 text-sm font-bold rounded-lg transition-all bg-blue-600 text-white shadow-[0_0_15px_rgba(37,99,235,0.4)]">Comparison</button>
        </div>

        <button onClick={fetchData} className="flex items-center gap-2 text-sm font-bold text-blue-400 hover:text-blue-300 transition-colors">
          <RefreshCw size={16} /> Refresh
        </button>
      </nav>

      <main className="max-w-[1500px] mx-auto px-4 md:px-8 pt-8 relative z-10">
        
        {/* Header */}
        <div className="mb-8 flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
          <div>
            <button onClick={() => navigate('/')} className="flex items-center gap-2 text-sm font-bold text-blue-400 hover:text-blue-300 mb-4">
              <ArrowLeft size={16} /> Back to Dashboard
            </button>
            <h1 className="text-4xl font-black text-white">Cross-Country <span className="text-blue-500">Comparison</span></h1>
            <p className="text-slate-400 mt-2">Live comparison of real regulatory updates across global authorities.</p>
          </div>

          {/* Category Selector */}
          <div className="flex flex-wrap bg-[#0a0a0a] p-1.5 rounded-xl border border-blue-900/30 gap-1">
            {categoriesToShow.slice(0, 6).map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-4 py-2 text-sm font-bold rounded-lg transition-all ${
                  selectedCategory === cat 
                    ? 'bg-blue-600 text-white shadow-[0_0_15px_rgba(37,99,235,0.4)]' 
                    : 'text-slate-500 hover:text-blue-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-4 rounded-xl mb-6 text-sm font-bold">
            {error}
          </div>
        )}

        {/* Matrix Table */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="bg-[#0a0a0a]/80 backdrop-blur-md rounded-3xl border border-blue-900/30 shadow-xl overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse min-w-[1200px]">
              
              <thead>
                <tr className="border-b border-slate-800 bg-[#050505]/80">
                  <th className="p-4 text-xs font-black text-slate-400 uppercase tracking-widest w-56 border-r border-slate-800 sticky left-0 bg-[#050505] z-10">
                    Comparison Attribute
                  </th>
                  {AUTHORITY_COLUMNS.map(auth => (
                    <th key={auth} className="p-4 text-xs font-black text-blue-400 uppercase tracking-widest border-r border-slate-800 last:border-r-0 min-w-[240px]">
                      {auth}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-800/70">
                
                {/* Row 1: Latest Headline */}
                <tr className="hover:bg-blue-950/10 transition-colors">
                  <td className="p-4 font-bold text-slate-300 text-sm border-r border-slate-800 sticky left-0 bg-[#0a0a0a] z-10">
                    Latest Headline
                  </td>
                  {AUTHORITY_COLUMNS.map(auth => {
                    const doc = matrix[auth];
                    return (
                      <td key={auth} className="p-4 border-r border-slate-800 last:border-r-0 align-top">
                        {doc ? (
                          <div className="font-bold text-white text-sm leading-snug">{doc.Headline}</div>
                        ) : (
                          <span className="text-slate-600 italic text-xs">No updates</span>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* Row 2: AI Summary */}
                <tr className="hover:bg-blue-950/10 transition-colors">
                  <td className="p-4 font-bold text-slate-300 text-sm border-r border-slate-800 sticky left-0 bg-[#0a0a0a] z-10">
                    AI Document Summary
                  </td>
                  {AUTHORITY_COLUMNS.map(auth => {
                    const doc = matrix[auth];
                    return (
                      <td key={auth} className="p-4 border-r border-slate-800 last:border-r-0 align-top">
                        {doc ? (
                          <p className="text-xs text-slate-400 leading-relaxed">{doc.AISummary}</p>
                        ) : (
                          <span className="text-slate-600 italic text-xs">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* Row 3: Impact Rating */}
                <tr className="hover:bg-blue-950/10 transition-colors">
                  <td className="p-4 font-bold text-slate-300 text-sm border-r border-slate-800 sticky left-0 bg-[#0a0a0a] z-10">
                    Impact Rating
                  </td>
                  {AUTHORITY_COLUMNS.map(auth => {
                    const doc = matrix[auth];
                    return (
                      <td key={auth} className="p-4 border-r border-slate-800 last:border-r-0 align-top">
                        {doc ? (
                          <span className={`px-2.5 py-1 rounded-md text-xs font-black uppercase ${
                            doc.ImpactRating === 'High' ? 'bg-red-500/10 text-red-400 border border-red-500/20' :
                            doc.ImpactRating === 'Medium' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' :
                            'bg-green-500/10 text-green-400 border border-green-500/20'
                          }`}>
                            {doc.ImpactRating}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* Row 4: Document Type & Date */}
                <tr className="hover:bg-blue-950/10 transition-colors">
                  <td className="p-4 font-bold text-slate-300 text-sm border-r border-slate-800 sticky left-0 bg-[#0a0a0a] z-10">
                    Type & Published Date
                  </td>
                  {AUTHORITY_COLUMNS.map(auth => {
                    const doc = matrix[auth];
                    return (
                      <td key={auth} className="p-4 border-r border-slate-800 last:border-r-0 align-top">
                        {doc ? (
                          <div>
                            <span className="text-xs font-bold text-emerald-400 block">{doc.DocumentType}</span>
                            <span className="text-xs text-slate-500 block mt-1">{new Date(doc.CreatedAt).toLocaleDateString()}</span>
                          </div>
                        ) : (
                          <span className="text-slate-600">—</span>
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