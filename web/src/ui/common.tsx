import { Component, useEffect, useState, type ReactNode } from 'react';

export const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export const Json = ({ value }: { value: unknown }) => <pre className="payload">{JSON.stringify(value, null, 2)}</pre>;
export const Notice = ({ children }: { children: ReactNode }) => <div className="notice" role="status">{children}</div>;
export const Panel = ({ title, children }: { title: ReactNode; children: ReactNode }) => <section className="panel space-y-4 p-5"><h2 className="text-lg font-semibold">{title}</h2>{children}</section>;
export function useRemote<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ load: typeof load; data?: T; error: string }>();
  useEffect(() => {
    let current = true;
    load().then(data => { if (current) setState({ load, data, error: '' }); }, e => { if (current) setState({ load, error: message(e) }); });
    return () => { current = false; };
  }, [load]);
  return state?.load === load ? state : { data: undefined, error: '' };
}
export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() {
    if (this.state.failed) return <Notice>This panel could not be displayed. <button className="btn" onClick={() => this.setState({ failed: false })}>Retry panel</button></Notice>;
    return this.props.children;
  }
}
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T ?? initial; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage is optional. */ } }, [key, value]);
  return [value, setValue] as const;
}


