import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Activity, ShieldAlert, Globe, TrendingUp, Briefcase, FileText, 
  ChevronDown, ChevronUp, 
  FlaskConical, Pill, Stethoscope, Dna, Microscope, Bug, 
  Syringe, Factory, Search, AlertTriangle, Cross, Apple, Dog,
  PieChart as PieIcon, BarChart2, RefreshCw
} from 'lucide-react';
import { 
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip, 
  BarChart, Bar, XAxis, YAxis, CartesianGrid 
} from 'recharts';

const CATEGORY_COLORS = [
  "#ea580c", "#d97706", "#b45309", "#92400e", "#78350f",
  "#a8a29e", "#78716c", "#57534e", "#44403c", "#fb923c",
  "#f59e0b", "#fbbf24", "#fde68a"
];

const CATEGORIES = [
  { name: "Clinical Trials", icon: FlaskConical, desc: "Trial approvals and protocols.", img: "https://images.unsplash.com/photo-1576086213369-97a306d36557?q=80&w=800&auto=format&fit=crop" },
  { name: "Pharmaceuticals", icon: Pill, desc: "Drug approvals and generics.", img: "https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?q=80&w=800&auto=format&fit=crop" },
  { name: "Medical Devices & IVDs", icon: Stethoscope, desc: "Device classifications and 510(k)s.", img: "https://images.unsplash.com/photo-1516549655169-df83a0774514?q=80&w=800&auto=format&fit=crop" },
  { name: "Biotechnology", icon: Dna, desc: "Cell and gene therapies.", img: "https://images.unsplash.com/photo-1532187863486-abf9dbad1b69?q=80&w=800&auto=format&fit=crop" },
  { name: "Biosimilars", icon: Microscope, desc: "Biosimilar approvals.", img: "https://images.unsplash.com/photo-1530026405186-ed1f13ce3e8b?q=80&w=800&auto=format&fit=crop" },
  { name: "Biologics", icon: Bug, desc: "Vaccines and therapeutic proteins.", img: "https://images.unsplash.com/photo-1579154204601-01588f351e67?q=80&w=800&auto=format&fit=crop" },
  { name: "Vaccines", icon: Syringe, desc: "Immunization schedules.", img: "https://images.unsplash.com/photo-1584483766114-2cea6facdf57?q=80&w=800&auto=format&fit=crop" },
  { name: "GMP", icon: Factory, desc: "Manufacturing standards and GDP.", img: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?q=80&w=800&auto=format&fit=crop" },
  { name: "GLP", icon: Search, desc: "Good Laboratory Practice.", img: "https://images.unsplash.com/photo-1582719508461-905c673771fd?q=80&w=800&auto=format&fit=crop" },
  { name: "Pharmacovigilance", icon: AlertTriangle, desc: "Safety alerts and PSURs.", img: "https://images.unsplash.com/photo-1579684385127-1ef15d508118?q=80&w=800&auto=format&fit=crop" },
  { name: "Materiovigilance", icon: Cross, desc: "Post-market surveillance.", img: "https://images.unsplash.com/photo-1551076805-e1869033e561?q=80&w=800&auto=format&fit=crop" },
  { name: "Food & Nutraceuticals", icon: Apple, desc: "Dietary supplements.", img: "https://images.unsplash.com/photo-1490645935967-10de6ba17061?q=80&w=800&auto=format&fit=crop" },
  { name: "Animal Health", icon: Dog, desc: "Veterinary medicines.", img: "https://images.unsplash.com/photo-1543466835-00a7907e9de1?q=80&w=800&auto=format&fit=crop" }
];

const containerVariants = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.08 } } };
const itemVariants = { hidden: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300 } } };

// FIX 1: Safely parse Categories (JSON array string or comma-separated)
const parseCategories = (catStr) => {
  if (!catStr) return [];
  try {
    const parsed = JSON.parse(catStr);
    if (Array.isArray(parsed)) return parsed.map(c => String(c).trim()).filter(Boolean);
  } catch (e) { /* ignore */ }
  return String(catStr)
    .replace(/[\[\]"]/g, '')
    .split(',')
    .map(c => c.trim())
    .filter(Boolean);
};

export default function Dashboard() {
  const [updates, setUpdates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [timeFilter, setTimeFilter] = useState("Weekly");
  const [activeDropdown, setActiveDropdown] = useState(null);
  const navigate = useNavigate();

  const fetchData = () => {
    setLoading(true);
    const token = localStorage.getItem('token');
    if (!token) { window.location.href = '/login'; return; }

    // PRODUCTION API ON PORT 8001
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

  useEffect(() => { fetchData(); }, []);

  useEffect(() => {
    const handleMouseMove = (e) => {
      const glow = document.querySelector('.mouse-glow');
      if (glow) {
        glow.style.setProperty('--mouse-x', `${e.clientX}px`);
        glow.style.setProperty('--mouse-y', `${e.clientY}px`);
      }
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  // FIX 2: Use parseCategories for category matching
  const getCategoryStats = (categoryName) => {
    const catUpdates = updates.filter(u => parseCategories(u.Categories).includes(categoryName));
    return { total: catUpdates.length, high: catUpdates.filter(u => u.ImpactRating === 'High').length };
  };

  const handleNavigateToDoc = (update) => {
    const cats = parseCategories(update.Categories);
    const primaryCategory = cats[0] || "Pharmaceuticals";
    navigate(`/category/${encodeURIComponent(primaryCategory)}`);
  };

  const timeFilteredUpdates = updates.filter(update => {
    const updateDate = new Date(update.CreatedAt);
    const now = new Date();
    const diffDays = Math.ceil(Math.abs(now - updateDate) / (1000 * 60 * 60 * 24));
    if (timeFilter === "Daily") return diffDays <= 1;
    if (timeFilter === "Weekly") return diffDays <= 7;
    if (timeFilter === "Monthly") return diffDays <= 30;
    return true;
  });

  // FIX 3: Pie chart uses parseCategories so no bracket/quote duplicates
  const categoryCountMap = {};
  timeFilteredUpdates.forEach(u => {
    const cats = parseCategories(u.Categories);
    const list = cats.length ? cats : ["Other"];
    list.forEach(c => { categoryCountMap[c] = (categoryCountMap[c] || 0) + 1; });
  });

  const pieData = Object.keys(categoryCountMap).map((cat, idx) => ({
    name: cat,
    value: categoryCountMap[cat],
    color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length]
  })).sort((a, b) => b.value - a.value);

  // Most Active Authorities
  const authorityCountMap = {};
  timeFilteredUpdates.forEach(u => {
    authorityCountMap[u.AuthorityName] = (authorityCountMap[u.AuthorityName] || 0) + 1;
  });

  const authorityBarData = Object.keys(authorityCountMap).map(auth => ({
    name: auth,
    updates: authorityCountMap[auth]
  })).sort((a, b) => b.updates - a.updates);

  const topAuthority = authorityBarData[0] || { name: "N/A", updates: 0 };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-[#F4F2EE]">
      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }} className="text-amber-600">
        <Activity size={48} />
      </motion.div>
    </div>
  );

  const highImpactUpdates = updates.filter(u => u.ImpactRating === 'High');
  const uniqueAuthorities = [...new Set(updates.map(u => u.AuthorityName))];

  return (
    <div className="min-h-screen pb-20 font-sans relative bg-[#F4F2EE] text-stone-800">
      <div className="cyber-grid"></div>
      <div className="glow-orb orb-1"></div>
      <div className="glow-orb orb-2"></div>
      <div className="mouse-glow"></div>

      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="relative z-10">
        
        {/* Top Nav */}
        <nav className="bg-white/90 backdrop-blur-xl border-b border-stone-200 px-6 md:px-8 py-4 flex justify-between items-center sticky top-0 z-50 shadow-sm">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate('/')}>
            <div className="bg-amber-600 p-2 rounded-xl text-white shadow-md shadow-amber-600/20">
              <Activity size={22} />
            </div>
            <span className="text-xl md:text-2xl font-black tracking-tight text-stone-900">Cliniminds <span className="text-amber-600">Intel</span></span>
          </div>

          <div className="hidden md:flex bg-stone-100 p-1.5 rounded-xl border border-stone-200 gap-1">
            <button onClick={() => navigate('/')} className="px-4 py-2 text-sm font-bold rounded-lg bg-amber-600 text-white shadow-sm">Home</button>
            <button onClick={() => navigate('/comparison')} className="px-4 py-2 text-sm font-bold rounded-lg text-stone-600 hover:text-amber-700">MMMC</button>
            <button onClick={() => navigate('/expert-summaries')} className="px-4 py-2 text-sm font-bold rounded-lg text-stone-600 hover:text-amber-700">Expert Insights</button>
            <button onClick={() => navigate('/contact')} className="px-4 py-2 text-sm font-bold rounded-lg text-stone-600 hover:text-amber-700">Contact Us</button>
          </div>

          <button 
            onClick={() => { localStorage.removeItem('token'); window.location.href = '/login'; }}
            className="text-sm font-bold text-orange-700 bg-orange-50 hover:bg-orange-100 px-4 py-2 rounded-xl transition-colors border border-orange-200"
          >
            Log Out
          </button>
        </nav>

        <main className="max-w-[1500px] mx-auto px-4 md:px-8 pt-8">
          
          {error && (
            <div className="bg-orange-50 border border-orange-200 text-orange-800 p-4 rounded-xl mb-6 text-sm font-bold flex justify-between items-center">
              <span>{error}</span>
              <button onClick={fetchData} className="underline text-xs">Retry</button>
            </div>
          )}

          {/* Top Metrics with Dropdowns */}
          <motion.div variants={containerVariants} initial="hidden" animate="show" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-10 relative z-20">
            
            {/* Total Updates */}
            <motion.div variants={itemVariants} className="relative">
              <div onClick={() => setActiveDropdown(activeDropdown === 'total' ? null : 'total')} className="cursor-pointer bg-white p-6 rounded-3xl shadow-sm border border-stone-200 hover:border-amber-500/60 hover:shadow-md transition-all duration-300 relative overflow-hidden group h-full">
                <div className="relative z-10 flex justify-between items-start">
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center mb-4 border border-amber-200"><FileText size={24} className="text-amber-600" /></div>
                    <p className="text-xs font-bold text-stone-500 uppercase tracking-widest mb-1">Total Updates</p>
                    <p className="text-4xl font-black text-stone-900">{updates.length}</p>
                  </div>
                  <div className="text-stone-400 mt-2">{activeDropdown === 'total' ? <ChevronUp size={20}/> : <ChevronDown size={20}/>}</div>
                </div>
              </div>
              <AnimatePresence>
                {activeDropdown === 'total' && (
                  <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="absolute top-full left-0 w-full mt-2 bg-white border border-stone-200 rounded-2xl shadow-xl z-50 max-h-64 overflow-y-auto p-2">
                    {updates.slice(0, 5).map(u => (
                      <div key={u.RecordID} onClick={() => handleNavigateToDoc(u)} className="p-3 hover:bg-amber-50 rounded-xl cursor-pointer border-b border-stone-100 last:border-0">
                        <p className="text-xs font-bold text-amber-700 mb-1">{u.AuthorityName}</p>
                        <p className="text-sm font-semibold text-stone-800 line-clamp-1">{u.Headline}</p>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>

            {/* High Impact */}
            <motion.div variants={itemVariants} className="relative">
              <div onClick={() => setActiveDropdown(activeDropdown === 'high' ? null : 'high')} className="cursor-pointer bg-white p-6 rounded-3xl shadow-sm border border-stone-200 hover:border-orange-400/60 hover:shadow-md transition-all duration-300 relative overflow-hidden group h-full">
                <div className="relative z-10 flex justify-between items-start">
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-orange-50 flex items-center justify-center mb-4 border border-orange-200"><ShieldAlert size={24} className="text-orange-600" /></div>
                    <p className="text-xs font-bold text-stone-500 uppercase tracking-widest mb-1">High Impact</p>
                    <p className="text-4xl font-black text-stone-900">{highImpactUpdates.length}</p>
                  </div>
                  <div className="text-stone-400 mt-2">{activeDropdown === 'high' ? <ChevronUp size={20}/> : <ChevronDown size={20}/>}</div>
                </div>
              </div>
              <AnimatePresence>
                {activeDropdown === 'high' && (
                  <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="absolute top-full left-0 w-full mt-2 bg-white border border-stone-200 rounded-2xl shadow-xl z-50 max-h-64 overflow-y-auto p-2">
                    {highImpactUpdates.map(u => (
                      <div key={u.RecordID} onClick={() => handleNavigateToDoc(u)} className="p-3 hover:bg-orange-50 rounded-xl cursor-pointer border-b border-stone-100 last:border-0">
                        <p className="text-xs font-bold text-orange-700 mb-1">{u.AuthorityName}</p>
                        <p className="text-sm font-semibold text-stone-800 line-clamp-1">{u.Headline}</p>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>

            {/* Authorities */}
            <motion.div variants={itemVariants} className="relative">
              <div onClick={() => setActiveDropdown(activeDropdown === 'auth' ? null : 'auth')} className="cursor-pointer bg-white p-6 rounded-3xl shadow-sm border border-stone-200 hover:border-stone-400/60 hover:shadow-md transition-all duration-300 relative overflow-hidden group h-full">
                <div className="relative z-10 flex justify-between items-start">
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-stone-100 flex items-center justify-center mb-4 border border-stone-200"><Globe size={24} className="text-stone-700" /></div>
                    <p className="text-xs font-bold text-stone-500 uppercase tracking-widest mb-1">Authorities</p>
                    <p className="text-4xl font-black text-stone-900">{uniqueAuthorities.length}</p>
                  </div>
                  <div className="text-stone-400 mt-2">{activeDropdown === 'auth' ? <ChevronUp size={20}/> : <ChevronDown size={20}/>}</div>
                </div>
              </div>
              <AnimatePresence>
                {activeDropdown === 'auth' && (
                  <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="absolute top-full left-0 w-full mt-2 bg-white border border-stone-200 rounded-2xl shadow-xl z-50 p-2">
                    {uniqueAuthorities.map(auth => (
                      <div key={auth} className="p-3 border-b border-stone-100 last:border-0">
                        <p className="text-sm font-semibold text-stone-800">{auth}</p>
                        <p className="text-xs text-stone-500">{updates.filter(u => u.AuthorityName === auth).length} updates</p>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>

            {/* Top Active Authority */}
            <motion.div variants={itemVariants} className="relative">
              <div className="bg-gradient-to-br from-amber-600 to-orange-700 p-6 rounded-3xl shadow-md text-white relative overflow-hidden h-full">
                <div className="relative z-10">
                  <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center mb-4 border border-white/30"><TrendingUp size={24} className="text-white" /></div>
                  <p className="text-xs font-bold text-amber-100 uppercase tracking-widest mb-1">Top Active ({timeFilter})</p>
                  <p className="text-2xl font-black truncate">{topAuthority.name}</p>
                  <p className="text-xs text-amber-100 font-bold mt-1">{topAuthority.updates} changes in period</p>
                </div>
              </div>
            </motion.div>

          </motion.div>

          {/* Analytics Section */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12">
            
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="lg:col-span-2 bg-white rounded-3xl shadow-sm border border-stone-200 p-6 md:p-8">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                <div>
                  <h2 className="text-2xl font-black text-stone-900 flex items-center gap-3">
                    <PieIcon className="text-amber-600" size={26} /> Category Change Distribution
                  </h2>
                  <p className="text-stone-500 text-sm mt-1">Percentage of regulatory updates by category</p>
                </div>
                <div className="flex bg-stone-100 p-1.5 rounded-xl border border-stone-200">
                  {["Daily", "Weekly", "Monthly"].map(t => (
                    <button key={t} onClick={() => setTimeFilter(t)} className={`px-4 py-2 text-xs font-bold rounded-lg transition-all ${timeFilter === t ? 'bg-amber-600 text-white shadow-sm' : 'text-stone-600 hover:text-amber-700'}`}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-[360px] w-full flex flex-col md:flex-row items-center">
                <div className="w-full md:w-1/2 h-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={65}
                        outerRadius={110}
                        paddingAngle={4}
                        animationBegin={0}
                        animationDuration={1200}
                      >
                        {pieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} stroke="#ffffff" strokeWidth={2} />
                        ))}
                      </Pie>
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#292524', borderColor: '#57534e', borderRadius: '12px', color: '#fff' }}
                        formatter={(value, name) => [`${value} updates`, name]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="w-full md:w-1/2 space-y-2 max-h-[300px] overflow-y-auto pr-2">
                  {pieData.map((entry, idx) => {
                    const total = pieData.reduce((acc, cur) => acc + cur.value, 0) || 1;
                    const percent = Math.round((entry.value / total) * 100);
                    return (
                      <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-stone-50 border border-stone-200/80 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: entry.color }}></span>
                          <span className="font-bold text-stone-700">{entry.name}</span>
                        </div>
                        <span className="font-black text-amber-700">{percent}% ({entry.value})</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </motion.div>

            <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="bg-white rounded-3xl shadow-sm border border-stone-200 p-6 md:p-8 flex flex-col">
              <div className="flex items-center gap-3 mb-6">
                <div className="bg-amber-100 border border-amber-200 p-2 rounded-lg text-amber-700"><BarChart2 size={22} /></div>
                <div>
                  <h2 className="text-xl font-black text-stone-900">Most Active Authorities</h2>
                  <p className="text-xs text-stone-500">Updates in {timeFilter} window</p>
                </div>
              </div>

              <div className="flex-1 h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={authorityBarData} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" horizontal={false} />
                    <XAxis type="number" stroke="#78716c" fontSize={11} />
                    <YAxis dataKey="name" type="category" stroke="#57534e" fontSize={10} width={95} />
                    <Tooltip contentStyle={{ backgroundColor: '#292524', borderColor: '#57534e', borderRadius: '10px', color: '#fff' }} />
                    <Bar dataKey="updates" fill="#d97706" radius={[0, 6, 6, 0]} animationDuration={1000} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-4 pt-4 border-t border-stone-200 text-xs text-stone-600">
                <span className="font-bold text-amber-700">{topAuthority.name}</span> is currently leading with <span className="text-stone-900 font-black">{topAuthority.updates}</span> changes.
              </div>
            </motion.div>
          </div>

          {/* Categories Row Tiles (FIXED LAYOUT) */}
          <div className="mb-8">
            <h2 className="text-3xl font-black text-stone-900 tracking-tight">Regulatory Categories</h2>
            <p className="text-stone-500 mt-2 text-lg">Select a category to explore deep intelligence.</p>
          </div>

          <motion.div variants={containerVariants} initial="hidden" animate="show" className="flex flex-col gap-4">
            {CATEGORIES.map(cat => {
              const stats = getCategoryStats(cat.name);
              const IconComponent = cat.icon;
              return (
                <motion.div 
                  variants={itemVariants}
                  whileHover={{ x: 6 }}
                  key={cat.name}
                  onClick={() => navigate(`/category/${encodeURIComponent(cat.name)}`)}
                  className="group relative bg-stone-800 rounded-2xl overflow-hidden border border-stone-700 hover:border-amber-500/70 hover:shadow-lg transition-all duration-500 shadow-md h-28 cursor-pointer flex items-center justify-between px-6"
                >
                  <div 
                    className="absolute inset-0 bg-cover bg-center transition-all duration-700 z-0 opacity-25 group-hover:opacity-55"
                    style={{ backgroundImage: `url(${cat.img})` }}
                  ></div>
                  <div className="absolute inset-0 bg-gradient-to-r from-stone-950 via-stone-900/85 to-stone-900/40 z-0"></div>
                  
                  <div className="relative z-10 flex items-center gap-4">
                    <div className="p-2.5 bg-stone-900/80 backdrop-blur-md rounded-xl border border-stone-700/60 group-hover:border-amber-500/50 transition-all duration-300">
                      <IconComponent size={26} className="text-amber-400 group-hover:text-amber-300" strokeWidth={2} />
                    </div>
                    <div>
                      <h3 className="text-lg font-black text-white group-hover:text-amber-300 transition-colors tracking-wide">{cat.name}</h3>
                      <p className="text-xs font-bold text-stone-300">{cat.desc}</p>
                    </div>
                  </div>

                  <div className="relative z-10 flex items-center gap-6">
                    {stats.high > 0 && (
                      <span className="bg-orange-600 text-white text-xs font-black px-2.5 py-1 rounded-lg flex items-center gap-1 shadow-md">
                        <ShieldAlert size={14}/> {stats.high} High
                      </span>
                    )}
                    <div className="text-right">
                      <p className="text-2xl font-black text-white">{stats.total}</p>
                      <p className="text-xs font-bold text-stone-400">updates</p>
                    </div>
                    <div className="w-24 h-1.5 bg-black/50 rounded-full overflow-hidden">
                      <div className="h-full bg-amber-500 w-1/3 group-hover:w-full transition-all duration-700"></div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        </main>
      </motion.div>
    </div>
  );
}