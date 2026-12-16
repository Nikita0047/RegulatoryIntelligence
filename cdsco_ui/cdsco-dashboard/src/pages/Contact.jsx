import { useNavigate } from 'react-router-dom';
import { Activity, Mail, Phone, MapPin, Send, ArrowLeft } from 'lucide-react';
import { motion } from 'framer-motion';

export default function Contact() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#050505] text-slate-200 font-sans relative">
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

        {/* STYLED NAVIGATION PILL */}
        <div className="hidden md:flex bg-[#0a0a0a] p-1.5 rounded-xl border border-blue-900/30 gap-1">
          <button 
            onClick={() => navigate('/')} 
            className="px-5 py-2 text-sm font-bold rounded-lg transition-all text-slate-500 hover:text-blue-400"
          >
            Home
          </button>
          <button 
            onClick={() => navigate('/contact')} 
            className="px-5 py-2 text-sm font-bold rounded-lg transition-all bg-blue-600 text-white shadow-[0_0_15px_rgba(37,99,235,0.4)]"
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

      <div className="flex items-center justify-center p-4 min-h-[calc(100vh-80px)] relative z-10">
        <motion.div 
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          className="bg-[#111111]/80 backdrop-blur-xl border border-blue-900/30 rounded-3xl p-8 md:p-12 max-w-2xl w-full shadow-2xl"
        >
          <h1 className="text-4xl font-black text-white mb-2">Contact <span className="text-blue-500">Us</span></h1>
          <p className="text-slate-400 mb-8">Have questions about the Regulatory Intelligence Platform? Get in touch.</p>

          <div className="space-y-6 mb-8">
            <div className="flex items-center gap-4 bg-[#0a0a0a] p-4 rounded-2xl border border-slate-800">
              <div className="bg-blue-500/10 p-3 rounded-xl text-blue-400"><Mail size={24} /></div>
              <div>
                <p className="text-xs text-slate-500 font-bold uppercase">Email</p>
                <p className="text-white font-semibold">support@cliniminds.com</p>
              </div>
            </div>
            <div className="flex items-center gap-4 bg-[#0a0a0a] p-4 rounded-2xl border border-slate-800">
              <div className="bg-emerald-500/10 p-3 rounded-xl text-emerald-400"><Phone size={24} /></div>
              <div>
                <p className="text-xs text-slate-500 font-bold uppercase">Phone</p>
                <p className="text-white font-semibold">+91 123 456 7890</p>
              </div>
            </div>
            <div className="flex items-center gap-4 bg-[#0a0a0a] p-4 rounded-2xl border border-slate-800">
              <div className="bg-purple-500/10 p-3 rounded-xl text-purple-400"><MapPin size={24} /></div>
              <div>
                <p className="text-xs text-slate-500 font-bold uppercase">Office</p>
                <p className="text-white font-semibold">Noida, India</p>
              </div>
            </div>
          </div>

          <form className="space-y-4">
            <input type="text" placeholder="Your Name" className="w-full bg-[#0a0a0a] border border-slate-800 rounded-xl p-3 text-white focus:outline-none focus:border-blue-500" />
            <input type="email" placeholder="Your Email" className="w-full bg-[#0a0a0a] border border-slate-800 rounded-xl p-3 text-white focus:outline-none focus:border-blue-500" />
            <textarea placeholder="Your Message" rows={4} className="w-full bg-[#0a0a0a] border border-slate-800 rounded-xl p-3 text-white focus:outline-none focus:border-blue-500"></textarea>
            <button type="submit" className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(37,99,235,0.3)]">
              Send Message <Send size={18} />
            </button>
          </form>
        </motion.div>
      </div>
    </div>
  );
}