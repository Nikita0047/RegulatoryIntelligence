import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
// FIX: Added ShieldAlert to the imports
import { Activity, ShieldAlert, Globe, TrendingUp, Briefcase, FileText } from 'lucide-react';
import { ComposableMap, Geographies, Geography, Marker } from "react-simple-maps";
import { motion } from 'framer-motion';

const geoUrl = "https://unpkg.com/world-atlas@2.0.2/countries-110m.json";

const CATEGORIES = [
  { name: "Clinical Trials", icon: "🧪", desc: "Trial approvals and protocols.", img: "https://images.unsplash.com/photo-1576086213369-97a306d36557?q=80&w=800&auto=format&fit=crop" },
  { name: "Pharmaceuticals", icon: "💊", desc: "Drug approvals and generics.", img: "https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?q=80&w=800&auto=format&fit=crop" },
  { name: "Medical Devices & IVDs", icon: "🩺", desc: "Device classifications and 510(k)s.", img: "https://images.unsplash.com/photo-1516549655169-df83a0774514?q=80&w=800&auto=format&fit=crop" },
  { name: "Biotechnology", icon: "🧬", desc: "Cell and gene therapies.", img: "https://images.unsplash.com/photo-1532187863486-abf9dbad1b69?q=80&w=800&auto=format&fit=crop" },
  // FIX: Changed Biosimilars image to a unique one
  { name: "Biosimilars", icon: "🔬", desc: "Biosimilar approvals.", img: "https://images.unsplash.com/photo-1530026405186-ed1f13ce3e8b?q=80&w=800&auto=format&fit=crop" },
  { name: "Biologics", icon: "🦠", desc: "Vaccines and therapeutic proteins.", img: "https://images.unsplash.com/photo-1579154204601-01588f351e67?q=80&w=800&auto=format&fit=crop" },
  { name: "Vaccines", icon: "💉", desc: "Immunization schedules.", img: "https://images.unsplash.com/photo-1584483766114-2cea6facdf57?q=80&w=800&auto=format&fit=crop" },
  { name: "GMP", icon: "🏭", desc: "Manufacturing standards and GDP.", img: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?q=80&w=800&auto=format&fit=crop" },
  { name: "GLP", icon: "🔎", desc: "Good Laboratory Practice.", img: "https://images.unsplash.com/photo-1582719508461-905c673771fd?q=80&w=800&auto=format&fit=crop" },
  { name: "Pharmacovigilance", icon: "⚠️", desc: "Safety alerts and PSURs.", img: "https://images.unsplash.com/photo-1579684385127-1ef15d508118?q=80&w=800&auto=format&fit=crop" },
  { name: "Materiovigilance", icon: "🩹", desc: "Post-market surveillance.", img: "https://images.unsplash.com/photo-1551076805-e1869033e561?q=80&w=800&auto=format&fit=crop" },
  { name: "Food & Nutraceuticals", icon: "🥗", desc: "Dietary supplements.", img: "https://images.unsplash.com/photo-1490645935967-10de6ba17061?q=80&w=800&auto=format&fit=crop" },
  { name: "Animal Health", icon: "🐕", desc: "Veterinary medicines.", img: "https://images.unsplash.com/photo-1543466835-00a7907e9de1?q=80&w=800&auto=format&fit=crop" }
];

const containerVariants = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.1 } } };
const itemVariants = { hidden: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300 } } };

export default function Dashboard() {
  const [updates, setUpdates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [timeFilter, setTimeFilter] = useState("Weekly");
  const navigate = useNavigate();

  useEffect(() => {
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
        }
        return res.json();
      })
      .then(data => { setUpdates(data); setLoading(false); })
      .catch(err => { console.error(err); setLoading(false); });
  }, []);

  const getCategoryStats = (categoryName) => {
    const catUpdates = updates.filter(u => u.Categories.includes(categoryName));
    return { total: catUpdates.length, high: catUpdates.filter(u => u.ImpactRating === 'High').length };
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-[#050505]">
      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }} className="text-blue-500">
        <Activity size={48} />
      </motion.div>
    </div>
  );

  return (
    <div className="min-h-screen pb-20 font-sans relative">
      {/* Background Animations */}
      <div className="cyber-grid"></div>
      <div className="glow-orb orb-1"></div>
      <div className="glow-orb orb-2"></div>

      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="relative z-10">
        
      {/* Top Nav */}
        <nav className="bg-[#050505]/80 backdrop-blur-xl border-b border-blue-900/30 px-6 md:px-8 py-4 flex justify-between items-center sticky top-0 z-50">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate('/')}>
            <div className="bg-blue-600/20 p-2 rounded-xl text-blue-500 border border-blue-500/30 shadow-[0_0_15px_rgba(59,130,246,0.3)]">
              <Activity size={22} />
            </div>
            <span className="text-xl md:text-2xl font-black tracking-tight text-white">Cliniminds <span className="text-blue-500">Intel</span></span>
          </div>

          {/* NAVIGATION PILL: Home / CCT / Contact Us */}
          <div className="hidden md:flex bg-[#0a0a0a] p-1.5 rounded-xl border border-blue-900/30 gap-1">
            <button 
              onClick={() => navigate('/')} 
              className="px-5 py-2 text-sm font-bold rounded-lg transition-all bg-blue-600 text-white shadow-[0_0_15px_rgba(37,99,235,0.4)]"
            >
              Home
            </button>
            <button 
              onClick={() => navigate('/comparison')} 
              className="px-5 py-2 text-sm font-bold rounded-lg transition-all text-slate-500 hover:text-blue-400"
            >
              CCT
            </button>
            <button 
              onClick={() => navigate('/contact')} 
              className="px-5 py-2 text-sm font-bold rounded-lg transition-all text-slate-500 hover:text-blue-400"
            >
              Contact Us
            </button>
          </div>

          <button 
            onClick={() => { localStorage.removeItem('token'); window.location.href = '/login'; }}
            className="text-sm font-bold text-red-400 bg-red-500/10 hover:bg-red-500/20 px-4 py-2 rounded-xl transition-colors border border-red-500/20"
          >
            Log Out
          </button>
        </nav>

        <main className="max-w-[1500px] mx-auto px-4 md:px-8 pt-8">
          
          {/* Top Metrics */}
          <motion.div variants={containerVariants} initial="hidden" animate="show" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
            {[
              { title: "Total Updates", val: updates.length, icon: FileText, color: "text-blue-400", bg: "bg-blue-500/10", border: "border-blue-500/20" },
              { title: "High Impact", val: updates.filter(u => u.ImpactRating === 'High').length, icon: ShieldAlert, color: "text-red-400", bg: "bg-red-500/10", border: "border-red-500/20" },
              { title: "Authorities", val: new Set(updates.map(u => u.AuthorityName)).size, icon: Globe, color: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/20" },
              { title: "Active Regions", val: 6, icon: Briefcase, color: "text-purple-400", bg: "bg-purple-500/10", border: "border-purple-500/20" }
            ].map((item, idx) => (
              <motion.div variants={itemVariants} key={idx} whileHover={{ y: -5 }} className={`bg-[#0a0a0a]/80 backdrop-blur-md p-6 rounded-3xl shadow-xl border ${item.border} relative overflow-hidden group`}>
                <div className={`absolute top-0 right-0 w-32 h-32 ${item.bg} rounded-bl-full opacity-30 group-hover:scale-110 transition-transform duration-500 blur-xl`}></div>
                <div className="relative z-10">
                  <div className={`w-12 h-12 rounded-xl ${item.bg} flex items-center justify-center mb-4 border ${item.border}`}>
                    <item.icon size={24} className={item.color} />
                  </div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">{item.title}</p>
                  <p className="text-4xl font-black text-white">{item.val}</p>
                </div>
              </motion.div>
            ))}
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12">
            {/* World Map Area */}
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5 }} className="lg:col-span-2 bg-[#0a0a0a]/80 backdrop-blur-md rounded-3xl shadow-xl border border-blue-900/30 p-6 md:p-8">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
                <div>
                  <h2 className="text-2xl font-black text-white flex items-center gap-3">
                    <Globe className="text-blue-500" size={28} /> Global Activity
                  </h2>
                </div>
                <div className="flex bg-[#050505] p-1.5 rounded-xl border border-blue-900/30">
                  {["Daily", "Weekly", "Monthly"].map(t => (
                    <button key={t} onClick={() => setTimeFilter(t)} className={`px-5 py-2 text-sm font-bold rounded-lg transition-all ${timeFilter === t ? 'bg-blue-600 text-white shadow-[0_0_15px_rgba(37,99,235,0.4)]' : 'text-slate-500 hover:text-blue-400'}`}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              
              <div className="h-[400px] w-full bg-[#050505] rounded-2xl overflow-hidden relative border border-blue-900/30 shadow-[inset_0_0_50px_rgba(0,0,0,0.8)]">
                <ComposableMap projectionConfig={{ scale: 140, center: [0, 10] }} width={800} height={400} style={{ width: "100%", height: "100%", outline: "none" }}>
                  <Geographies geography={geoUrl}>
                    {({ geographies }) => geographies.map((geo) => (
                      <Geography key={geo.rsmKey} geography={geo} fill="#111111" stroke="#1e3a8a" strokeWidth={0.5} style={{ default: { outline: "none" }, hover: { fill: "#1e3a8a", outline: "none", transition: { duration: 200 } } }} />
                    ))}
                  </Geographies>
                  <Marker coordinates={[-95, 38]}><motion.circle r={8} fill="#ef4444" stroke="#fff" strokeWidth={1.5} animate={{ scale: [1, 1.4, 1], opacity: [1, 0.7, 1] }} transition={{ repeat: Infinity, duration: 2 }} /></Marker>
                  <Marker coordinates={[78, 20]}><motion.circle r={12} fill="#ef4444" stroke="#fff" strokeWidth={1.5} animate={{ scale: [1, 1.4, 1], opacity: [1, 0.7, 1] }} transition={{ repeat: Infinity, duration: 2, delay: 0.5 }} /></Marker>
                  <Marker coordinates={[10, 51]}><motion.circle r={6} fill="#f59e0b" stroke="#fff" strokeWidth={1.5} animate={{ scale: [1, 1.4, 1], opacity: [1, 0.7, 1] }} transition={{ repeat: Infinity, duration: 2, delay: 1 }} /></Marker>
                </ComposableMap>
              </div>
            </motion.div>

            {/* Key Highlights */}
            <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, delay: 0.2 }} className="bg-[#0a0a0a]/80 backdrop-blur-md rounded-3xl shadow-xl border border-blue-900/30 p-6 md:p-8 flex flex-col">
              <div className="flex items-center gap-3 mb-6">
                <div className="bg-red-500/20 border border-red-500/30 p-2 rounded-lg text-red-400 shadow-[0_0_15px_rgba(239,68,68,0.3)]"><TrendingUp size={24} /></div>
                <h2 className="text-2xl font-black text-white">Highlights</h2>
              </div>
              <div className="flex-1 overflow-y-auto pr-2 space-y-4 custom-scrollbar">
                {updates.filter(u => u.ImpactRating === 'High').slice(0, 5).map((update) => (
                  <motion.div whileHover={{ scale: 1.02 }} key={update.RecordID} className="p-4 bg-gradient-to-r from-red-950/40 to-[#111111] rounded-2xl border border-red-900/30 cursor-pointer">
                    <div className="flex justify-between items-start mb-2">
                      <span className="text-xs font-black text-red-400 bg-red-500/10 px-2 py-1 rounded-md uppercase">High Impact</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-200 line-clamp-2 leading-snug">{update.Headline}</h3>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>

          {/* Categories Grid with Images */}
          <div className="mb-8">
            <h2 className="text-3xl font-black text-white tracking-tight">Regulatory Categories</h2>
            <p className="text-slate-400 mt-2 text-lg">Select a category to explore deep intelligence.</p>
          </div>

          <motion.div variants={containerVariants} initial="hidden" animate="show" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {CATEGORIES.map(cat => {
              const stats = getCategoryStats(cat.name);
              return (
                <motion.div 
                  variants={itemVariants}
                  whileHover={{ y: -8 }}
                  key={cat.name}
                  onClick={() => navigate(`/category/${encodeURIComponent(cat.name)}`)}
                  className="group relative bg-[#0a0a0a] rounded-3xl overflow-hidden border border-slate-800 hover:border-blue-500/50 transition-all duration-500 shadow-xl h-64 cursor-pointer flex flex-col justify-end p-6"
                >
                  {/* Background Image */}
                  <div 
                    className="absolute inset-0 bg-cover bg-center transition-all duration-700 z-0 opacity-60 group-hover:opacity-100 group-hover:scale-110"
                    style={{ backgroundImage: `url(${cat.img})` }}
                  ></div>
                  
                  {/* Dark Overlay for text readability */}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#050505] via-[#050505]/70 to-transparent z-0"></div>
                  
                  {/* Content */}
                  <div className="relative z-10 drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">
                    <div className="flex justify-between items-start mb-2">
                      <span className="text-4xl drop-shadow-2xl group-hover:scale-110 transition-transform duration-300">{cat.icon}</span>
                      {stats.high > 0 && (
                        <span className="bg-red-600 text-white text-xs font-black px-2.5 py-1 rounded-lg flex items-center gap-1 shadow-[0_0_15px_rgba(239,68,68,0.8)]">
                          <ShieldAlert size={14}/> {stats.high}
                        </span>
                      )}
                    </div>
                    
                    <h3 className="text-xl font-black text-white group-hover:text-blue-400 transition-colors mb-1 tracking-wide">{cat.name}</h3>
                    <p className="text-sm font-bold text-slate-200 mb-4">{stats.total} regulatory updates</p>
                    
                    <div className="w-full h-1.5 bg-black/50 rounded-full overflow-hidden backdrop-blur-md">
                      <div className="h-full bg-blue-500 w-1/3 group-hover:w-full transition-all duration-700 shadow-[0_0_10px_rgba(59,130,246,1)]"></div>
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