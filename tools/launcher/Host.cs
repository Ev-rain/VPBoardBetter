using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// VP Board Better 的自绘窗口宿主：自己画标题栏，里面装一台 WebView2。
// 页面仍然由本地 server.js 提供，退出时顺手把服务和 QOJ 浏览器一起关掉。
static class Host
{
    const int PORT = 8787;
    const int WM_NCLBUTTONDOWN = 0x00A1;
    const int HTCAPTION = 2;
    const int HTLEFT = 10, HTRIGHT = 11, HTTOP = 12, HTTOPLEFT = 13, HTTOPRIGHT = 14,
              HTBOTTOM = 15, HTBOTTOMLEFT = 16, HTBOTTOMRIGHT = 17;
    const int WS_THICKFRAME = 0x00040000;
    const int WS_MINIMIZEBOX = 0x00020000;
    const int WS_MAXIMIZEBOX = 0x00010000;
    const int WS_SYSMENU = 0x00080000;
    const int WS_CAPTION = 0x00C00000;
    const int WM_NCCALCSIZE = 0x0083;
    const int WM_NCHITTEST = 0x0084;
    const int WM_NCACTIVATE = 0x0086;
    const int WM_ACTIVATE = 0x0006;
    const int WM_ACTIVATEAPP = 0x001C;
    const uint SWP_NOSIZE = 0x0001;
    const uint SWP_NOMOVE = 0x0002;
    const uint SWP_NOZORDER = 0x0004;
    const uint SWP_SHOWWINDOW = 0x0040;
    const uint SWP_NOACTIVATE = 0x0010;
    const uint SWP_FRAMECHANGED = 0x0020;

    [StructLayout(LayoutKind.Sequential)] struct Margins { public int Left, Right, Top, Bottom; }
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    [DllImport("user32.dll")]
    static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string LogPath = Path.Combine(Root, "_host.log");
    static readonly string StatePath = Path.Combine(Root, "_window.json");

        static Process _server;
        static System.Threading.Mutex _single;
        static string StartupProblem = "";
    public static bool Fallback;

    static readonly object LogLock = new object();
    public static void Log(string msg)
    {
        try
        {
            lock (LogLock)
                File.AppendAllText(LogPath, DateTime.Now.ToString("HH:mm:ss.fff") + " " + msg + "\r\n");
        }
        catch { }
    }

    [STAThread]
    static void Main(string[] args)
    {
        bool stop = Has(args, "-stop");
        bool self = Has(args, "-selftest");
        try { File.Delete(LogPath); } catch { }
        Log("start pid=" + Process.GetCurrentProcess().Id + (self ? " selftest" : ""));

        if (stop) { StopEverything(); return; }

        bool fresh;
        _single = new System.Threading.Mutex(true, "Local\\VPBoardBetter.SingleInstance", out fresh);
        if (!fresh)
        {
            // 前一个实例可能还在启动（窗口还没创建），等最多 3 秒再决定
            for (int i = 0; i < 10; i++)
            {
                if (ActivateExisting()) { Log("已有窗口，切到前台后退出"); return; }
                System.Threading.Thread.Sleep(300);
            }
            Log("已有实例，但 3 秒内没有找到它的窗口，退出");
            return;
        }

        Application.ThreadException += delegate(object s2, System.Threading.ThreadExceptionEventArgs e2) { Log("thread exception: " + e2.Exception); };
        AppDomain.CurrentDomain.UnhandledException += delegate(object s2, UnhandledExceptionEventArgs e2) { Log("unhandled: " + e2.ExceptionObject); };
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        if (PortOpen()) PortReady = true;
        else StartServerInBackground();

        var f = new Frame();
        f.Shown += delegate { f.StartBrowser(self); };
        Application.Run(f);

        Log("window closed");
        if (!Fallback) StopEverything();
    }

    static bool ActivateExisting()
    {
        IntPtr visible = IntPtr.Zero;
        IntPtr any = IntPtr.Zero;
        EnumWindows(delegate(IntPtr h, IntPtr p2)
        {
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            try
            {
                Process pr = Process.GetProcessById((int)pid);
                if (!string.Equals(pr.ProcessName, "VPBoardBetter", StringComparison.OrdinalIgnoreCase)) return true;
            }
            catch { return true; }
            if (GetWindow(h, GW_OWNER) != IntPtr.Zero) return true;
            if (any == IntPtr.Zero) any = h;
            if (IsWindowVisible(h)) { visible = h; return false; }
            return true;
        }, IntPtr.Zero);

        IntPtr found = visible != IntPtr.Zero ? visible : any;
        if (found == IntPtr.Zero) return false;

        bool iconic = IsIconic(found);
        ShowWindow(found, iconic ? 9 : 5);            // 最小化才还原，其它情况只显示，别把最大化/尺寸改掉
        SetWindowPos(found, IntPtr.Zero, 0, 0, 0, 0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW); // IntPtr.Zero = HWND_TOP
        BringWindowToTop(found);
        bool ok = SetForegroundWindow(found);
        if (!ok) { FlashWindow(found, true); ok = true; }
        Log("激活已有窗口 hwnd=0x" + found.ToInt64().ToString("X") + " iconic=" + iconic + " foreground=" + ok);
        return true;
    }

    static bool Has(string[] args, string flag)
    {
        foreach (string a in args) if (string.Equals(a, flag, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    // ---------- 服务 ----------

    public static bool PortOpen()
    {
        try
        {
            using (var c = new TcpClient())
            {
                IAsyncResult ar = c.BeginConnect("127.0.0.1", PORT, null, null);
                if (!ar.AsyncWaitHandle.WaitOne(150)) return false;
                c.EndConnect(ar);
                return true;
            }
        }
        catch { return false; }
    }

    static string FindNode()
    {
        /* 发行包自带的运行时优先，用户无需另装 Node。 */
        foreach (string bundled in new string[] {
            Path.Combine(Root, "runtime", "node", "node.exe"),
            Path.Combine(Root, "node.exe") })
            if (File.Exists(bundled)) return bundled;
        string path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string dir in path.Split(';'))
        {
            if (dir.Trim().Length == 0) continue;
            string p = Path.Combine(dir.Trim(), "node.exe");
            if (File.Exists(p)) return p;
        }
        foreach (string p in new string[] {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs", "node.exe") })
            if (File.Exists(p)) return p;
        return null;
    }

    static bool NodeSupported(string node)
    {
        try
        {
            var psi = new ProcessStartInfo(node, "--version");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            using (var p = Process.Start(psi))
            {
                if (p == null) return false;
                string output = p.StandardOutput.ReadLine() ?? "";
                if (!p.WaitForExit(3000)) { try { p.Kill(); } catch { } return false; }
                if (p.ExitCode != 0) return false;
                string majorText = output.Trim().TrimStart('v').Split('.')[0];
                int major;
                return int.TryParse(majorText, out major) && major >= 18;
            }
        }
        catch { return false; }
    }

    static Process StartServer()
    {
        string node = FindNode();
        if (node == null)
        {
            StartupProblem = "缺少 Node.js 运行时：请使用包含 runtime 目录的最新发行包，或安装 Node.js 18 以上版本";
            Log("找不到 node.exe");
            return null;
        }
        if (!NodeSupported(node))
        {
            StartupProblem = "Node.js 版本过旧或无法启动：需要 Node.js 18 以上版本";
            Log("node.exe 版本不满足要求: " + node);
            return null;
        }
        try
        {
            var psi = new ProcessStartInfo(node, "server.js");
            psi.WorkingDirectory = Root;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process p = Process.Start(psi);
            Log("已启动 node server.js pid=" + p.Id);
            return p;
        }
        catch (Exception ex) { Log("启动 node 失败: " + ex.Message); return null; }
    }

    public static bool PortReady;

    static void StartServerInBackground()
    {
        var t = new Thread(delegate()
        {
            Process p = StartServer();
            _server = p;
            if (p == null) return;
            for (int i = 0; i < 300; i++)
            {
                if (PortOpen()) { PortReady = true; Log("服务已就绪 +" + (i * 100) + "ms"); return; }
                Thread.Sleep(100);
            }
            Log("服务 30s 未就绪");
        });
        t.IsBackground = true;
        t.Name = "server-start";
        t.Start();
    }

    static void StopEverything()
    {
        try
        {
            foreach (int pid in ListenerPids())
            {
                try { Process.GetProcessById(pid).Kill(); Log("已结束服务进程 " + pid); }
                catch (Exception ex) { Log("结束 " + pid + " 失败: " + ex.Message); }
            }
            foreach (Process p in Process.GetProcessesByName("msedge"))
            {
                try
                {
                    string cmd = CmdLineOf(p.Id);
                    if (cmd != null && cmd.IndexOf("vpb-qoj-", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        p.Kill();
                        Log("已结束 QOJ 浏览器 " + p.Id);
                    }
                }
                catch { }
            }
            string temp = Path.GetTempPath();
            foreach (string dir in Directory.GetDirectories(temp, "vpb-qoj-*"))
            {
                try { Directory.Delete(dir, true); } catch { }
            }
        }
        catch (Exception ex) { Log("清理失败: " + ex.Message); }
    }

    public static void LaunchEdgeFallback()
    {
        try
        {
            string edge = null;
            foreach (string root in new string[] {
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles) })
            {
                string p = Path.Combine(root, "Microsoft", "Edge", "Application", "msedge.exe");
                if (File.Exists(p)) { edge = p; break; }
            }
            if (edge == null) { MessageBox.Show("找不到 Edge，也没有可用的 WebView2 运行时。", "VP Board Better"); return; }
            var st = WinState.Load();
            try
            {
                string prune = Path.Combine(Root, "tools", "prune-profile.ps1");
                if (File.Exists(prune))
                {
                    var pp = new ProcessStartInfo("powershell.exe",
                        "-NoProfile -ExecutionPolicy Bypass -File " + Quote(prune) + " -Profile " + Quote(Path.Combine(Root, ".app-profile")));
                    pp.UseShellExecute = false;
                    pp.CreateNoWindow = true;
                    Process.Start(pp);
                    Log("已清理 .app-profile 缓存");
                }
            }
            catch (Exception ex2) { Log("清理缓存失败: " + ex2.Message); }
            string args = "--app=http://127.0.0.1:" + PORT + "/ --window-size=" + st.w + "," + st.h +
                " --window-position=" + st.x + "," + st.y +
                " --user-data-dir=" + Quote(Path.Combine(Root, ".app-profile")) +
                " --no-first-run --no-default-browser-check --disable-sync";
            var psi = new ProcessStartInfo(edge, args);
            psi.UseShellExecute = false;
            Process.Start(psi);
            Log("已用 Edge --app 打开");
        }
        catch (Exception ex) { Log("Edge fallback 失败: " + ex.Message); }
    }

    static string Quote(string path) { return ((char)34).ToString() + path + ((char)34).ToString(); }

    static List<int> ListenerPids()
    {
        var list = new List<int>();
        try
        {
            int size = 0;
            GetExtendedTcpTable(IntPtr.Zero, ref size, false, 2, 3, 0);
            IntPtr buf = Marshal.AllocHGlobal(size);
            try
            {
                if (GetExtendedTcpTable(buf, ref size, false, 2, 3, 0) == 0)
                {
                    int count = Marshal.ReadInt32(buf);
                    IntPtr row = (IntPtr)((long)buf + 4);
                    int rowSize = Marshal.SizeOf(typeof(MibTcpRow));
                    for (int i = 0; i < count; i++)
                    {
                        MibTcpRow r = (MibTcpRow)Marshal.PtrToStructure((IntPtr)((long)row + i * rowSize), typeof(MibTcpRow));
                        int port = ((r.localPort & 0xFF) << 8) | ((r.localPort >> 8) & 0xFF);
                        if (port == PORT && r.pid > 0 && !list.Contains(r.pid)) list.Add(r.pid);
                    }
                }
            }
            finally { Marshal.FreeHGlobal(buf); }
        }
        catch (Exception ex) { Log("取监听进程失败: " + ex.Message); }
        return list;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct MibTcpRow
    {
        public int state, localAddr, localPort, remoteAddr, remotePort, pid;
    }

    [DllImport("iphlpapi.dll", SetLastError = true)]
    static extern int GetExtendedTcpTable(IntPtr table, ref int size, bool order, int af, int tableClass, int reserved);

    static string CmdLineOf(int pid)
    {
        try
        {
            using (var mos = new System.Management.ManagementObjectSearcher(
                "SELECT CommandLine FROM Win32_Process WHERE ProcessId=" + pid))
                foreach (System.Management.ManagementObject o in mos.Get())
                    return o["CommandLine"] as string;
        }
        catch { }
        return null;
    }

    // ---------- 窗口状态 ----------

    public class WinState
    {
        public int w = 1280, h = 820, x = 200, y = 120;
        public bool max;

        public static WinState Load()
        {
            var s = new WinState();
            try
            {
                if (!File.Exists(StatePath)) return s;
                string text = File.ReadAllText(StatePath);
                s.w = ReadInt(text, "\"w\"", s.w);
                s.h = ReadInt(text, "\"h\"", s.h);
                s.x = ReadInt(text, "\"x\"", s.x);
                s.y = ReadInt(text, "\"y\"", s.y);
                s.max = text.IndexOf("\"max\":true", StringComparison.Ordinal) >= 0;
            }
            catch { }
            if (s.w < 900) s.w = 1280;
            if (s.h < 600) s.h = 820;
            if (s.w > 8000) s.w = 8000;
            if (s.h > 5000) s.h = 5000;
            if (Math.Abs(s.x) > 20000) s.x = 200;
            if (Math.Abs(s.y) > 20000) s.y = 120;
            return s;
        }

        static int ReadInt(string text, string key, int fallback)
        {
            int i = text.IndexOf(key, StringComparison.Ordinal);
            if (i < 0) return fallback;
            i = text.IndexOf(':', i);
            if (i < 0) return fallback;
            int j = i + 1;
            while (j < text.Length && (text[j] == ' ' || text[j] == '\t')) j++;
            int start = j;
            if (j < text.Length && text[j] == '-') j++;
            while (j < text.Length && char.IsDigit(text[j])) j++;
            int v;
            if (j > start && int.TryParse(text.Substring(start, j - start), out v)) return v;
            return fallback;
        }

        public void Save()
        {
            try
            {
                string json = "{\"w\":" + w + ",\"h\":" + h + ",\"x\":" + x + ",\"y\":" + y +
                              ",\"max\":" + (max ? "true" : "false") + ",\"ts\":" + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + "}";
                File.WriteAllText(StatePath, json);
            }
            catch { }
        }
    }

    // ---------- 窗口 ----------

    class Splash : Control
    {
        readonly System.Windows.Forms.Timer _anim;
        int _phase;
        string _text = "正在载入榜单…";
        bool _error;

        public Splash()
        {
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
            Dock = DockStyle.Fill;
            BackColor = Color.FromArgb(10, 14, 19);
            _anim = new System.Windows.Forms.Timer { Interval = 33 };
            _anim.Tick += delegate { _phase = (_phase + 5) % 360; Invalidate(); };
            _anim.Start();
        }

        public void SetError(string text)
        {
            _text = text;
            _error = true;
            Invalidate();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) _anim.Dispose();
            base.Dispose(disposing);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Color.FromArgb(10, 14, 19));
            int cx = Width / 2, cy = Height / 2;
            try
            {
                using (Icon ico = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
                {
                    if (ico != null) g.DrawIcon(ico, new Rectangle(cx - 28, cy - 66, 56, 56));
                }
            }
            catch { }
            using (var nameFont = new Font("Segoe UI Semibold", 9f))
                TextRenderer.DrawText(g, "VP BOARD BETTER", nameFont, new Rectangle(0, cy + 2, Width, 22),
                    Color.FromArgb(150, 162, 178), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);

            int barW = Math.Min(260, Math.Max(120, Width / 4));
            int x = cx - barW / 2, y = cy + 34;
            using (var bg = new SolidBrush(Color.FromArgb(26, 33, 42)))
                g.FillRectangle(bg, x, y, barW, 3);
            if (!_error)
            {
                int w1 = 72;
                int pos = (int)((Math.Sin(_phase * Math.PI / 180.0) * 0.5 + 0.5) * (barW - w1));
                using (var fg = new LinearGradientBrush(new Rectangle(x + pos, y, w1, 3),
                    Color.FromArgb(120, 201, 60), Color.FromArgb(255, 201, 60), 0f))
                    g.FillRectangle(fg, x + pos, y, w1, 3);
            }

            using (var tipFont = new Font("Segoe UI", 9f))
                TextRenderer.DrawText(g, _text, tipFont, new Rectangle(0, y + 12, Width, 22),
                    _error ? Color.FromArgb(226, 108, 108) : Color.FromArgb(110, 122, 138),
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        }
    }

    public class Frame : Form
    {
        Panel _bar, _body;
        Label _title;
        Splash _splash;
        Icon _barIcon;
        TitleButton _min, _max, _close;
        WebView2 _view;
        System.Windows.Forms.Timer _saveTimer;
        WinState _state;
        bool _browserReady;
        bool _closing;
        bool _selfTest;
        bool _testFailed;
        int _resizeBorder = 6;
        const int GRIP = 5;
        const int BAR_H = 48;
        const int BTN_H = 46;

        static bool OnScreen(Rectangle r)
        {
            foreach (Screen s in Screen.AllScreens)
            {
                Rectangle hit = Rectangle.Intersect(s.WorkingArea, r);
                if (hit.Width >= 240 && hit.Height >= 160) return true;
            }
            return false;
        }

        public Frame()
        {
            _state = WinState.Load();

            Text = "VP Board Better";
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); }
            catch { }
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(10, 14, 19);
            MinimumSize = new Size(900, 600);
            Size = new Size(_state.w, _state.h);
            Location = new Point(_state.x, _state.y);
            if (!OnScreen(Bounds))
            {
                Rectangle wa = Screen.PrimaryScreen.WorkingArea;
                Size = new Size(Math.Min(1280, wa.Width - 80), Math.Min(820, wa.Height - 80));
                Location = new Point(wa.X + (wa.Width - Width) / 2, wa.Y + (wa.Height - Height) / 2);
            }
            if (_state.max) WindowState = FormWindowState.Maximized;
            KeyPreview = false;

            _bar = new Panel();
            _bar.Height = BAR_H;
            _bar.BackColor = Color.FromArgb(22, 25, 30);
            _bar.Paint += PaintBar;
            _bar.MouseDown += delegate(object s2, MouseEventArgs e) { BarMouseDown(_bar, e); };
            _bar.MouseMove += delegate(object s2, MouseEventArgs e) { BarMouseMove(_bar, e); };
            _bar.MouseUp += delegate(object s2, MouseEventArgs e) { BarMouseUp(_bar, e); };

            _title = new Label();
            _title.AutoSize = false;
            _title.Text = "";
            _title.AutoEllipsis = true;
            _title.ForeColor = Color.FromArgb(226, 232, 240);
            _title.BackColor = Color.Transparent;
            _title.Font = new Font("Segoe UI Semibold", 11f, FontStyle.Regular);
            _title.SetBounds(52, 0, 400, BAR_H - 2);
            _title.TextAlign = ContentAlignment.MiddleLeft;
            _title.MouseDown += delegate(object s2, MouseEventArgs e) { BarMouseDown(_title, e); };
            _title.MouseMove += delegate(object s2, MouseEventArgs e) { BarMouseMove(_title, e); };
            _title.MouseUp += delegate(object s2, MouseEventArgs e) { BarMouseUp(_title, e); };

            _min = MakeButton("\uE921", false, delegate { WindowState = FormWindowState.Minimized; });
            _max = MakeButton("\uE922", false, delegate { ToggleMax(); });
            _close = MakeButton("\uE8BB", true, delegate { Close(); });

            _bar.Controls.Add(_title);
            _bar.Controls.Add(_min);
            _bar.Controls.Add(_max);
            _bar.Controls.Add(_close);
            _body = new Panel();
            _body.BackColor = Color.FromArgb(16, 18, 22);
            Controls.Add(_body);
            Controls.Add(_bar);
            _bar.BringToFront();
            LayoutParts();

            _saveTimer = new System.Windows.Forms.Timer();
            _saveTimer.Interval = 700;
            _saveTimer.Tick += delegate { _saveTimer.Stop(); SaveState(); };

            ResizeEnd += delegate { QueueSave(); };
            Move += delegate { QueueSave(); };
            Resize += delegate { LayoutParts(); };
            FormClosing += OnClosing;
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            ApplyFrameAttrs();
        }

        // 去掉系统那圈 1px 边框；窗口激活状态变化后要重新设一遍，否则会冒出灰白边
        void ApplyFrameAttrs()
        {
            try
            {
                int noBorder = unchecked((int)0xFFFFFFFE);
                int round = 2;
                int dark = 1;
                int hr1 = DwmSetWindowAttribute(Handle, 34, ref noBorder, 4);
                int hr2 = DwmSetWindowAttribute(Handle, 33, ref round, 4);
                int hr3 = DwmSetWindowAttribute(Handle, 20, ref dark, 4);
                Host.Log("dwm border=" + hr1 + " corner=" + hr2 + " dark=" + hr3);
            }
            catch (Exception ex) { Host.Log("dwm failed: " + ex.Message); }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.Style |= WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU;
                cp.Style &= ~WS_CAPTION;
                return cp;
            }
        }

        static string IconFont()
        {
            foreach (FontFamily f in FontFamily.Families)
                if (string.Equals(f.Name, "Segoe Fluent Icons", StringComparison.OrdinalIgnoreCase)) return "Segoe Fluent Icons";
            return "Segoe MDL2 Assets";
        }

        void UpdateMaxGlyph()
        {
            if (_max != null) _max.Text = WindowState == FormWindowState.Maximized ? "\uE923" : "\uE922";
        }

        TitleButton MakeButton(string glyph, bool isClose, EventHandler onClick)
        {
            var b = new TitleButton(glyph, isClose);
            b.Width = 46;
            b.Height = 36;
            b.TabStop = false;
            b.Click += onClick;
            return b;
        }

        /// <summary>标题条按钮：自己画 hover 底色和字形，不用系统主题。</summary>
        sealed class TitleButton : Control
        {
            readonly bool _isClose;
            bool _hover;

            public TitleButton(string glyph, bool isClose)
            {
                Text = glyph;
                _isClose = isClose;
                SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
                SetStyle(ControlStyles.SupportsTransparentBackColor, true);
                BackColor = Color.Transparent;
            }

            protected override void OnMouseEnter(EventArgs e)
            {
                _hover = true;
                Invalidate();
                base.OnMouseEnter(e);
            }

            protected override void OnMouseLeave(EventArgs e)
            {
                _hover = false;
                Invalidate();
                base.OnMouseLeave(e);
            }

            protected override void OnPaint(PaintEventArgs e)
            {
                Graphics g = e.Graphics;
                if (_hover)
                {
                    Color bg = _isClose ? Color.FromArgb(232, 17, 35) : Color.FromArgb(38, 255, 255, 255);
                    using (var brush = new SolidBrush(bg)) g.FillRectangle(brush, ClientRectangle);
                }
                Color fg = _isClose && _hover ? Color.White : Color.FromArgb(200, 208, 220);
                using (var font = new Font(IconFont(), 10f, FontStyle.Regular))
                {
                    TextRenderer.DrawText(g, Text, font, ClientRectangle, fg,
                        TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
                }
            }
        }

        void UpdateBarTitle()
        {
            string t = "";
            try { if (_view != null && _view.CoreWebView2 != null) t = _view.CoreWebView2.DocumentTitle ?? ""; } catch { }
            string suffix = " · VP Board Better";
            string name = "";
            int i = t.IndexOf(suffix, StringComparison.Ordinal);
            if (i > 0) name = t.Substring(0, i).Trim();
            if (name.StartsWith("VP Board Better", StringComparison.Ordinal)) name = "";
            _title.Text = name;
            try { Text = name.Length == 0 ? "VP Board Better" : name + " · VP Board Better"; } catch { }
        }


        void LayoutParts()
        {
            if (_bar == null || _body == null) return;
            int barH = _bar.Height;
            _bar.SetBounds(0, 0, ClientSize.Width, barH);
            _body.SetBounds(GRIP, barH, Math.Max(0, ClientSize.Width - GRIP * 2), Math.Max(0, ClientSize.Height - barH - GRIP));
            LayoutButtons();
            if (_title != null)
            {
                int left = 52;
                int right = Math.Max(left + 120, _bar.ClientSize.Width - 138 - 16);
                _title.SetBounds(left, 0, right - left, Math.Max(20, barH - 2));
            }
            UpdateMaxGlyph();
        }

        void LayoutButtons()
        {
            if (_bar == null || _min == null) return;
            int y = 0;
            int right = _bar.ClientSize.Width;
            _close.SetBounds(right - 46, y, 46, BTN_H);
            _max.SetBounds(right - 92, y, 46, BTN_H);
            _min.SetBounds(right - 138, y, 46, BTN_H);
        }

        void PaintBar(object s, PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            Rectangle r = _bar.ClientRectangle;
            using (var brush = new LinearGradientBrush(r, Color.FromArgb(19, 29, 40), Color.FromArgb(11, 16, 22), 90f))
                g.FillRectangle(brush, r);
            using (var pen = new Pen(Color.FromArgb(255, 201, 60), 1f))
            {
                g.DrawLine(pen, 0, r.Height - 2, r.Width, r.Height - 2);
                g.DrawLine(pen, 0, r.Height - 1, r.Width, r.Height - 1);
            }

            g.SmoothingMode = SmoothingMode.AntiAlias;
            try
            {
                if (_barIcon == null) _barIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (_barIcon != null) g.DrawIcon(_barIcon, new Rectangle(14, (r.Height - 26) / 2, 26, 26));
            }
            catch { }
        }

        void QueueSave()
        {
            if (_saveTimer != null) { _saveTimer.Stop(); _saveTimer.Start(); }
        }

        void SaveState()
        {
            // 最小化时 Bounds 无意义（-32000），改用 RestoreBounds 记它还原后的样子
            Rectangle b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            if (b.Width < 400 || b.Height < 300) return;
            _state.w = b.Width;
            _state.h = b.Height;
            _state.x = b.X;
            _state.y = b.Y;
            _state.max = WindowState == FormWindowState.Maximized;
            _state.Save();
        }

        long _barClickMs = 0;
        int _barClickX = 0;
        int _barClickY = 0;
        bool _barDown = false;
        bool _barDragging = false;
        Point _barDownPt;

        // 按下先不启动系统拖动循环：等真正移动 5px 再交回系统（保住贴边吸附），
        // 抬起时按「时间 + 位置」自己判定双击 —— Control 没有 CS_DBLCLKS，e.Clicks 恒为 1。
        void BarMouseDown(Control src, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            _barDown = true;
            _barDragging = false;
            _barDownPt = src.PointToScreen(e.Location);
        }

        void BarMouseMove(Control src, MouseEventArgs e)
        {
            if (!_barDown || _barDragging) return;
            if ((Control.MouseButtons & MouseButtons.Left) == 0) { _barDown = false; return; }
            Point p = src.PointToScreen(e.Location);
            if (Math.Abs(p.X - _barDownPt.X) + Math.Abs(p.Y - _barDownPt.Y) < 5) return;

            _barDragging = true;
            _barClickMs = 0;
            ReleaseCapture();
            SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
            _barDown = false;
            _barDragging = false;
        }

        void BarMouseUp(Control src, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left || !_barDown) return;
            _barDown = false;
            if (_barDragging) { _barDragging = false; return; }

            Point p = src.PointToScreen(e.Location);
            long now = DateTime.Now.Ticks / 10000;
            bool dbl = _barClickMs > 0 && now - _barClickMs <= GetDoubleClickTime()
                && Math.Abs(p.X - _barClickX) <= 4 && Math.Abs(p.Y - _barClickY) <= 4;
            if (dbl)
            {
                _barClickMs = 0;
                ToggleMax();
                return;
            }
            _barClickMs = now;
            _barClickX = p.X;
            _barClickY = p.Y;
        }

        protected override void OnDeactivate(EventArgs e)
        {
            _barDown = false;
            _barDragging = false;
            base.OnDeactivate(e);
        }

        void ToggleMax()
        {
            if (WindowState == FormWindowState.Maximized) WindowState = FormWindowState.Normal;
            else
            {
                MaximizedBounds = Screen.FromHandle(Handle).WorkingArea;
                WindowState = FormWindowState.Maximized;
            }
        }

        public void StartBrowser(bool selfTest)
        {
            _selfTest = selfTest;
            LayoutButtons();
            _view = new WebView2();
            _view.Dock = DockStyle.Fill;
            _view.DefaultBackgroundColor = Color.FromArgb(16, 18, 22);
            string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VPBoardBetter", "wv2");
            try { Directory.CreateDirectory(data); } catch { }
            _view.CreationProperties = new CoreWebView2CreationProperties { UserDataFolder = data };
            _view.CoreWebView2InitializationCompleted += OnBrowserInit;
            Host.Log("adding WebView2 control");
            try { _body.Controls.Add(_view); } catch (Exception ex) { Host.Log("add failed: " + ex); }
            _splash = new Splash();
            _body.Controls.Add(_splash);
            _splash.BringToFront();
            var probe = new System.Windows.Forms.Timer();
            probe.Interval = 4000;
            probe.Tick += delegate
            {
                probe.Stop();
                Host.Log("probe core=" + (_view.CoreWebView2 == null ? "null" : "ok") + " ready=" + _browserReady);
            };
            probe.Start();


            var guard = new System.Windows.Forms.Timer();
            guard.Interval = 12000;
            guard.Tick += delegate
            {
                guard.Stop();
                if (_browserReady) return;
                Host.Log("browser not ready after 12s, fallback");
                if (selfTest) { _testFailed = true; Close(); return; }
                Host.Fallback = true;
                Host.LaunchEdgeFallback();
                Close();
            };
            guard.Start();
            // 立刻开始初始化 WebView2，不要等定时器：自动初始化并不可靠，
            // 之前用 2.5s 的兜底定时器才发现，等于每次启动都白等 2.5 秒。
            try
            {
                System.Threading.Tasks.Task init = _view.EnsureCoreWebView2Async(null);
                init.ContinueWith(delegate(System.Threading.Tasks.Task tt)
                {
                    string msg = tt.IsFaulted ? (tt.Exception == null ? "faulted" : tt.Exception.GetBaseException().Message) : "ok";
                    Host.Log("ensure result: " + msg);
                });
            }
            catch (Exception ex) { Host.Log("ensure threw: " + ex.Message); }
        }

        void OnBrowserInit(object s, CoreWebView2InitializationCompletedEventArgs e)
        {
            Host.Log("browser init ok=" + e.IsSuccess + (e.InitializationException == null ? "" : " err=" + e.InitializationException.Message));
            if (!e.IsSuccess)
            {
                if (_selfTest) { _testFailed = true; Close(); return; }
                Host.Log("WebView2 不可用，改用 Edge 窗口打开");
                if (_splash != null) _splash.Visible = false;
                Host.Fallback = true;
                Host.LaunchEdgeFallback();
                Close();
                return;
            }
            _browserReady = true;
            try
            {
                _view.CoreWebView2.DocumentTitleChanged += delegate { UpdateBarTitle(); };
                UpdateBarTitle();
                _view.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                _view.CoreWebView2.Settings.IsStatusBarEnabled = false;
                _view.CoreWebView2.NavigationCompleted += delegate(object s2, CoreWebView2NavigationCompletedEventArgs e2)
                {
                    Host.Log("nav ok=" + e2.IsSuccess + " url=" + _view.Source);
                if (_splash != null) _splash.Visible = false;
                    if (_selfTest) { _testFailed = false; var t = new System.Windows.Forms.Timer(); t.Interval = 1200; t.Tick += delegate { t.Stop(); Close(); }; t.Start(); }
                };
                NavigateWhenReady();
            }
            catch (Exception ex) { Host.Log("navigate err " + ex.Message); }
        }

        void NavigateWhenReady()
        {
            if (Host.PortReady)
            {
                try { _view.CoreWebView2.Navigate("http://127.0.0.1:" + PORT + "/?host=1"); }
                catch (Exception ex) { Host.Log("navigate err " + ex.Message); }
                return;
            }
            var t = new System.Windows.Forms.Timer { Interval = 60 };
            int ticks = 0;
            t.Tick += delegate
            {
                ticks++;
                if (Host.PortReady)
                {
                    t.Stop(); t.Dispose();
                    try { _view.CoreWebView2.Navigate("http://127.0.0.1:" + PORT + "/?host=1"); }
                    catch (Exception ex) { Host.Log("navigate err " + ex.Message); }
                    return;
                }
                if (ticks > 500)
                {
                    t.Stop(); t.Dispose();
                    Host.Log("等待服务超时");
                    if (_splash != null) _splash.SetError(String.IsNullOrEmpty(Host.StartupProblem)
                        ? "本地服务没有启动（端口 " + PORT + "）" : Host.StartupProblem);
                }
            };
            t.Start();
        }

        void OnClosing(object s, FormClosingEventArgs e)
        {
            if (_closing) return;
            SaveState();
            _closing = true;
            Host.Log("closing, saving state");
            try { if (_view != null) { _body.Controls.Remove(_view); _view.Dispose(); } } catch { }
            if (_selfTest) Environment.ExitCode = _testFailed ? 1 : 0;
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_NCACTIVATE)
            {
                // 交回默认处理会让系统重画非客户区，Alt+Tab 之后就会出现一圈灰白边
                m.Result = (IntPtr)1;
                return;
            }

            if (m.Msg == WM_ACTIVATE || m.Msg == WM_ACTIVATEAPP)
            {
                base.WndProc(ref m);
                ApplyFrameAttrs();
                SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
                Invalidate(true);
                return;
            }

            if (m.Msg == 0x0083) // WM_NCCALCSIZE：客户区铺满整个窗口，去掉系统那圈边框
            {
                if (m.WParam != IntPtr.Zero) m.Result = IntPtr.Zero;
                return;
            }

            if (m.Msg == WM_NCHITTEST && WindowState == FormWindowState.Normal)
            {
                {
                    int sx = (short)((long)m.LParam & 0xFFFF);
                    int sy = (short)(((long)m.LParam >> 16) & 0xFFFF);
                    Point p = PointToClient(new Point(sx, sy));
                    int c = _resizeBorder;
                    bool left = p.X <= c, right = p.X >= ClientSize.Width - 1 - c;
                    bool top = p.Y <= c, bottom = p.Y >= ClientSize.Height - 1 - c;
                    if (left && top) { m.Result = (IntPtr)HTTOPLEFT; return; }
                    if (right && top) { m.Result = (IntPtr)HTTOPRIGHT; return; }
                    if (left && bottom) { m.Result = (IntPtr)HTBOTTOMLEFT; return; }
                    if (right && bottom) { m.Result = (IntPtr)HTBOTTOMRIGHT; return; }
                    if (left) { m.Result = (IntPtr)HTLEFT; return; }
                    if (right) { m.Result = (IntPtr)HTRIGHT; return; }
                    if (top) { m.Result = (IntPtr)HTTOP; return; }
                    if (bottom) { m.Result = (IntPtr)HTBOTTOM; return; }
                }
                m.Result = (IntPtr)1;
                return;
            }
            base.WndProc(ref m);
        }
    }

    [DllImport("user32.dll")]
    static extern bool ReleaseCapture();
    [DllImport("user32.dll")]
    static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")]
    static extern uint GetDoubleClickTime();
    [DllImport("user32.dll")]
    static extern bool EnumWindows(EnumProc cb, IntPtr p);
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")]
    static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")]
    static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")]
    static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")]
    static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")]
    static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")]
    static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")]
    static extern bool FlashWindow(IntPtr h, bool invert);
    delegate bool EnumProc(IntPtr h, IntPtr p);
    const uint GW_OWNER = 4;
}
