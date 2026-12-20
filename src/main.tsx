import {installBrowserLifecycleDiagnostics} from '@/lib/browserLifecycleDiagnostics';
import {AppSecuritySetup} from '@/components/AppSecuritySetup';
import {AppSecurityStatusSync} from '@/components/AppSecurityStatusSync';
import {NativeSessionGate} from '@/components/NativeSessionGate';
import {NativeMobileShell} from '@/components/NativeMobileShell';
import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import {SchoolProContextProvider} from "@/hooks/useSchoolProContext";
import { AuthProvider } from "@/context/AuthContext";
import { enforceDeploymentSurface } from "@/lib/deploymentSurface";
import { ToastProvider } from "@/components/ui/Toast";
import "./index.css";

class StartupErrorBoundary extends Component<{children:ReactNode},{error:Error|null}> {
  state={error:null as Error|null};
  static getDerivedStateFromError(error:Error){return{error};}
  componentDidCatch(error:Error,info:ErrorInfo){console.error("IHLink SchoolPro startup/render error",error,info);}
  render(){if(this.state.error)return <main style={{minHeight:"100vh",padding:32,fontFamily:"system-ui,sans-serif",background:"#fff",color:"#071A3D"}}><h1 style={{fontSize:24,fontWeight:800}}>SchoolPro could not start</h1><p style={{marginTop:12}}>Please close and reopen SchoolPro. If this continues, contact support.</p></main>;return this.props.children;}
}
installBrowserLifecycleDiagnostics();
enforceDeploymentSurface();
document.documentElement.dataset.appearance=localStorage.getItem("ihlink-appearance")||"light";
document.documentElement.dataset.density=localStorage.getItem("ihlink-density")||"comfortable";
const root=document.getElementById("root");if(!root)throw new Error("IHLink SchoolPro root element was not found.");
createRoot(root).render(<StrictMode><StartupErrorBoundary><BrowserRouter><NativeSessionGate><AuthProvider><SchoolProContextProvider><ToastProvider><NativeMobileShell><App/><AppSecuritySetup/><AppSecurityStatusSync/></NativeMobileShell></ToastProvider></SchoolProContextProvider></AuthProvider></NativeSessionGate></BrowserRouter></StartupErrorBoundary></StrictMode>);
