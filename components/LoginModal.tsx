
import React, { useState } from 'react';
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from '../services/firebase';

interface LoginModalProps {
  onClose: () => void;
  onError: (msg: string) => void;
}

const LoginModal: React.FC<LoginModalProps> = ({ onClose, onError }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
      onClose();
    } catch (err: any) {
      console.error("Login error:", err);
      onError(err.message || "Failed to sign in. Please check your credentials.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-kw-black/60 backdrop-blur-md" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl overflow-hidden animate-in zoom-in duration-300">
        <div className="bg-primary h-2 w-full" />
        <div className="p-10">
          <div className="text-center mb-10">
            <div className="w-16 h-16 bg-primary mx-auto mb-6 flex items-center justify-center rounded-2xl shadow-xl shadow-primary/20 rotate-3">
              <span className="text-white font-black text-2xl">KW</span>
            </div>
            <h2 className="text-3xl font-black text-kw-black tracking-tight mb-2">Welcome Back</h2>
            <p className="text-slate-500 font-medium">Sign in to manage your training ecosystem.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 ml-1 tracking-widest">KW Email</label>
              <input 
                type="email" 
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full bg-slate-50 border-none rounded-xl px-4 py-4 focus:ring-2 focus:ring-primary/40 outline-none font-bold text-sm"
                placeholder="agent@kw.com"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 ml-1 tracking-widest">Password</label>
              <input 
                type="password" 
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full bg-slate-50 border-none rounded-xl px-4 py-4 focus:ring-2 focus:ring-primary/40 outline-none font-bold text-sm"
                placeholder="••••••••"
              />
            </div>
            
            <div className="flex items-center justify-between py-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className="rounded text-primary focus:ring-primary border-slate-300" />
                <span className="text-xs font-bold text-slate-500">Remember me</span>
              </label>
              <a href="#" className="text-xs font-black text-primary uppercase tracking-tighter hover:underline">Forgot password?</a>
            </div>

            <button 
              type="submit"
              disabled={isLoading}
              className="w-full py-4 bg-kw-black text-white rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl hover:bg-black hover:scale-[1.02] active:scale-95 transition-all mt-4 disabled:opacity-50"
            >
              {isLoading ? "Authenticating..." : "Sign In"}
            </button>
          </form>

          <div className="mt-8 pt-8 border-t border-slate-100 text-center">
            <p className="text-sm text-slate-500 font-medium">Not an admin? <button className="text-primary font-bold hover:underline">Request Access</button></p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginModal;
