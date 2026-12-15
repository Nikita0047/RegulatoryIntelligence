import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Filter, ShieldAlert, Calendar, ChevronRight, X, Frown } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export default function CategoryDetails() {
  const { categoryName } = useParams();
  const navigate = useNavigate();
  const [updates, setUpdates] = useState([]);
  const [loading, setLoading] = useState(true);

  const [filterImpact, setFilterImpact] = useState([]);
  const [filterAuthority, setFilterAuthority] = useState([]);
  const [filterDate, setFilterDate] = useState("All");

  useEffect(() => {
    window.scrollTo(0, 0);
    
    const token = localStorage.getItem('token');
    if (!token) {
      window.location.href = '/login';
      return;
    }

    fetch('http://localhost:8001/api/updates', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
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
        // Ensure data is an array before filtering
        if (Array.isArray(data)) {
          const catData = data.filter(u => u.Categories.includes(categoryName));
          setUpdates(catData);
        } else {
          console.error("API did not return an array:", data);
        }
        setLoading(false);
      })
      .catch(err => { 
        console.error(err); 
        setLoading(false); 
      });
  }, [categoryName]);

  const authorities = [...new Set(updates.map(u => u.AuthorityName))];

  const filteredUpdates = updates.filter(u => {
    if (filterImpact.length > 0 && !filterImpact.includes(u.ImpactRating)) return false;
    if (filterAuthority.length > 0 && !filterAuthority.includes(u.AuthorityName)) return false;
    if (filterDate !== "All") {
      const date = new Date(u.CreatedAt);
      const now = new Date();
      const diffTime = Math.abs(now - date);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      if (filterDate === "Today" && diffDays > 1) return false;
      if (filterDate === "Week" && diffDays > 7) return false;
      if (filterDate === "Month" && diffDays > 30) return false;
    }
    return true;
  });

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-[#0a0a0a]">
      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }} className="text-blue-500">
        <Filter size={48} />
      </motion.div>
    </div>
  );

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="min-h-screen bg-[#0a0a0a] flex flex-col font-sans text-slate-200">
      
      {/* Top Nav */}
      <nav className="bg-[#0a0a0a]/80 backdrop-blur-xl border-b border-blue-900/30 px-6 md:px-8 py-4 flex justify-between items-center sticky top-0 z-50 shadow-[0_4px_30px_rgba(0,0,0,0.5)]">
        <div className="flex items-center gap-3 cursor-pointer group" onClick={() => navigate('/')}>
          <div className="bg-[#111111] p-2 rounded-full group-hover:bg-blue-600 transition-colors border border-slate-800">
            <ArrowLeft size={20} className="text-blue-400 group-hover:text-white" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-300 group-hover:text-white transition-colors">Back to Dashboard</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-slate-500 text-sm font-bold tracking-wide uppercase">Viewing:</span>
          <span className="bg-blue-500/10 text-blue-400 border border-blue-500/30 px-3 py-1 rounded-full text-sm font-black shadow-[0_0_15px_rgba(59,130,246,0.2)]">{categoryName}</span>
        </div>
      </nav>

      <main className="flex-1 max-w-[1500px] w-full mx-auto px-4 md:px-8 py-8 flex flex-col lg:flex-row gap-8">
        
        {/* Left Sidebar (Filters) */}
        <motion.aside initial={{ x: -50, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className="w-full lg:w-72 flex-shrink-0">
          <div className="bg-[#111111] rounded-3xl shadow-xl border border-blue-900/30 p-6 sticky top-24">
            <div className="flex items-center justify-between mb-6 border-b border-slate-800 pb-4">
              <div className="flex items-center gap-2">
                <Filter size={20} className="text-blue-500"/>
                <h2 className="font-black text-white text-lg uppercase tracking-wide">Filters</h2>
              </div>
              {(filterImpact.length > 0 || filterAuthority.length > 0 || filterDate !== "All") && (
                <button 
                  onClick={() => { setFilterImpact([]); setFilterAuthority([]); setFilterDate("All"); }}
                  className="text-xs font-black text-red-400 hover:text-red-300 bg-red-500/10 border border-red-500/20 px-2 py-1 rounded transition-colors"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Impact Filter */}
            <div className="mb-8">
              <h3 className="text-xs font-bold text-slate-500 mb-3 uppercase tracking-widest">Impact Level</h3>
              <div className="space-y-2">
                {['High', 'Medium', 'Low'].map(level => (
                  <label key={level} className="flex items-center gap-3 cursor-pointer group">
                    <input 
                      type="checkbox" 
                      checked={filterImpact.includes(level)}
                      onChange={(e) => {
                        if (e.target.checked) setFilterImpact([...filterImpact, level]);
                        else setFilterImpact(filterImpact.filter(i => i !== level));
                      }}
                      className="w-5 h-5 bg-[#0a0a0a] border-slate-700 rounded text-blue-600 focus:ring-blue-500 focus:ring-offset-[#111111] cursor-pointer"
                    />
                    <span className={`text-sm font-bold group-hover:text-white transition-colors ${
                      level === 'High' ? 'text-red-400' : level === 'Medium' ? 'text-amber-400' : 'text-green-400'
                    }`}>{level}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Date Filter */}
            <div className="mb-8">
              <h3 className="text-xs font-bold text-slate-500 mb-3 uppercase tracking-widest">Date Range</h3>
              <div className="relative">
                <Calendar className="absolute left-3 top-3 text-slate-500" size={16} />
                <select 
                  value={filterDate} 
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[#0a0a0a] border border-slate-800 rounded-xl text-sm font-bold text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none cursor-pointer"
                >
                  <option value="All">All Time</option>
                  <option value="Today">Today</option>
                  <option value="Week">Last 7 Days</option>
                  <option value="Month">Last 30 Days</option>
                </select>
              </div>
            </div>

            {/* Authority Filter */}
            <div>
              <h3 className="text-xs font-bold text-slate-500 mb-3 uppercase tracking-widest">Authority</h3>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
                {authorities.map(auth => (
                  <label key={auth} className="flex items-center gap-3 cursor-pointer group">
                    <input 
                      type="checkbox" 
                      checked={filterAuthority.includes(auth)}
                      onChange={(e) => {
                        if (e.target.checked) setFilterAuthority([...filterAuthority, auth]);
                        else setFilterAuthority(filterAuthority.filter(i => i !== auth));
                      }}
                      className="w-5 h-5 bg-[#0a0a0a] border-slate-700 rounded text-blue-600 focus:ring-blue-500 focus:ring-offset-[#111111] cursor-pointer"
                    />
                    <span className="text-sm font-bold text-slate-400 group-hover:text-blue-400 transition-colors">{auth}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </motion.aside>

        {/* Main Content */}
        <div className="flex-1">
          <motion.div initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mb-6 flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
            <div>
              <h1 className="text-4xl font-black text-white mb-2">{categoryName} Updates</h1>
              <p className="text-slate-400 text-lg font-medium">Showing <span className="font-black text-blue-500">{filteredUpdates.length}</span> results based on your filters.</p>
            </div>
          </motion.div>

          <AnimatePresence mode="popLayout">
            {filteredUpdates.length === 0 ? (
              <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="bg-[#111111] p-16 rounded-3xl border border-blue-900/30 text-center shadow-xl flex flex-col items-center">
                <div className="bg-[#0a0a0a] p-4 rounded-full mb-4 border border-slate-800">
                  <Frown size={48} className="text-slate-600" />
                </div>
                <h3 className="text-2xl font-black text-white mb-2">No matching updates</h3>
                <p className="text-slate-400 text-lg">Try adjusting your filters to see more results.</p>
              </motion.div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {filteredUpdates.map((update, idx) => (
                  <motion.div 
                    layout
                    initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ duration: 0.2, delay: idx * 0.05 }}
                    key={update.RecordID} 
                    className="bg-[#111111] p-6 rounded-3xl shadow-xl border border-slate-800 hover:border-blue-500/40 hover:shadow-[0_0_30px_rgba(37,99,235,0.1)] transition-all duration-300 flex flex-col group"
                  >
                    <div className="flex justify-between items-start mb-5">
                      <span className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
                        update.ImpactRating === 'High' ? 'bg-red-500/10 text-red-400 border border-red-500/20 shadow-[0_0_10px_rgba(239,68,68,0.1)]' :
                        update.ImpactRating === 'Medium' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' : 
                        'bg-green-500/10 text-green-400 border border-green-500/20'
                      }`}>
                        {update.ImpactRating === 'High' && <ShieldAlert size={14}/>}
                        {update.ImpactRating}
                      </span>
                      <span className="text-sm font-bold text-slate-500 flex items-center gap-1.5">
                        <Calendar size={16} /> 
                        {new Date(update.CreatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                    </div>
                    
                    <h3 className="text-xl font-bold text-slate-200 mb-3 leading-snug group-hover:text-blue-400 transition-colors">{update.Headline}</h3>
                    
                    <div className="text-xs font-black text-slate-500 bg-[#0a0a0a] px-3 py-1.5 rounded-lg w-fit mb-5 uppercase tracking-wide border border-slate-800">
                      {update.AuthorityName} • {update.DocumentType}
                    </div>

                    <p className="text-slate-400 text-sm leading-relaxed mb-8 flex-grow">
                      {update.AISummary}
                    </p>

                    <a 
                      href={update.SourceUrl} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="mt-auto w-full py-3 bg-slate-800 hover:bg-blue-600 text-white text-center rounded-xl font-bold transition-all duration-300 flex items-center justify-center gap-2 group-hover:shadow-[0_0_20px_rgba(37,99,235,0.4)]"
                    >
                      Read Source Document <ChevronRight size={18} />
                    </a>
                  </motion.div>
                ))}
              </div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </motion.div>
  );
}