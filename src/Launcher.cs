using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

class Launcher : Form {
    readonly WebView2 panel = new WebView2();
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly Process worker = new Process();
    bool started, fullscreen, wasMaximized;
    Rectangle beforeFullscreen;
    void UpdateCorners() {
        if (fullscreen || WindowState!=FormWindowState.Normal) { Region=null; return; }
        using (var shape=new System.Drawing.Drawing2D.GraphicsPath()) {
            int d=32;
            shape.AddArc(0,0,d,d,180,90);
            shape.AddArc(Width-d,0,d,d,270,90);
            shape.AddArc(Width-d,Height-d,d,d,0,90);
            shape.AddArc(0,Height-d,d,d,90,90);
            shape.CloseFigure();
            Region=new Region(shape);
        }
    }
    void ToggleFullscreen() {
        if (!fullscreen) {
            var screen=Screen.FromControl(this);
            wasMaximized=WindowState==FormWindowState.Maximized;
            beforeFullscreen=wasMaximized?RestoreBounds:Bounds;
            fullscreen=true;
            WindowState=FormWindowState.Normal;
            Bounds=screen.Bounds;
        } else {
            fullscreen=false;
            Bounds=beforeFullscreen;
            if(wasMaximized) WindowState=FormWindowState.Maximized;
        }
        UpdateCorners();
        panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {eventName="fullscreen",enabled=fullscreen}));
    }
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    const string page = "https://uglycraft.local/index.html";

    [STAThread] static void Main() {
        Application.EnableVisualStyles();
        Application.Run(new Launcher());
    }
    Launcher() {
        Text = "UglyCraft";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(800,520);
        Size = new Size(Math.Min(1280, Screen.PrimaryScreen.WorkingArea.Width),
                        Math.Min(800, Screen.PrimaryScreen.WorkingArea.Height));
        MaximizedBounds = Screen.PrimaryScreen.WorkingArea;
        panel.Dock = DockStyle.Fill;
        BackColor = panel.DefaultBackgroundColor = Color.FromArgb(25,19,40);
        Controls.Add(panel);
        SizeChanged+=delegate{UpdateCorners();};
        UpdateCorners();
        Shown += async delegate {
            try {
                var appDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"UglyCraft");
                Directory.CreateDirectory(appDir);
#if TEST
                appDir=Path.Combine(root,"build","test");
                Directory.CreateDirectory(appDir);
#endif
                worker.StartInfo = new ProcessStartInfo(Path.Combine(root,"runtime","python.exe"),"-u -X utf8 \""+Path.Combine(root,"src","main.py")+"\"") {
                    WorkingDirectory=appDir, CreateNoWindow=true, UseShellExecute=false,
                    RedirectStandardInput=true, RedirectStandardOutput=true, StandardOutputEncoding=Encoding.UTF8
                };
                worker.OutputDataReceived += (s,e) => {
                    if (e.Data!=null && e.Data.StartsWith("{") && !IsDisposed)
                        BeginInvoke((Action)(()=> {if (panel.CoreWebView2!=null) panel.CoreWebView2.PostWebMessageAsJson(e.Data);}));
                };
                started=worker.Start();
                worker.BeginOutputReadLine();
                var environment = await CoreWebView2Environment.CreateAsync(null,Path.Combine(appDir,"web"));
                await panel.EnsureCoreWebView2Async(environment);
                var web=panel.CoreWebView2;
                web.Settings.AreDefaultContextMenusEnabled=false;
                web.Settings.IsZoomControlEnabled=false;
                web.Settings.IsNonClientRegionSupportEnabled=true;
                web.Settings.AreDevToolsEnabled=false;
                web.Settings.AreBrowserAcceleratorKeysEnabled=false;
                web.SetVirtualHostNameToFolderMapping("uglycraft.local",Path.Combine(root,"ui"),CoreWebView2HostResourceAccessKind.Deny);
                web.NavigationStarting += (s,e)=>{ e.Cancel=e.Uri!=page; };
                web.NewWindowRequested += (s,e)=>{e.Handled=true;};
                web.WebMessageReceived += Message;
#if TEST
                web.NavigationCompleted += async delegate {
                    await System.Threading.Tasks.Task.Delay(650);
                    foreach(var line in File.ReadAllLines(Path.Combine(root,"build","checks.txt"))) {
                        if(line.StartsWith("size ")) {
                            var parts=line.Split(' ');
                            Size=new Size(int.Parse(parts[1]),int.Parse(parts[2]));
                        } else if(line.StartsWith("snap ")) {
                            await System.Threading.Tasks.Task.Delay(550);
                            using(var file=File.Create(Path.Combine(root,"build",line.Substring(5)+".png")))
                                await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
                        } else if(line.StartsWith("wait ")) {
                            await System.Threading.Tasks.Task.Delay(int.Parse(line.Substring(5)));
                        } else {
                            var result=await web.ExecuteScriptAsync(line);
                            File.AppendAllText(Path.Combine(root,"build","check.log"),result+"\n");
                        }
                    }
                    Close();
                };
#endif
                web.Navigate(page);
            } catch(Exception e) { MessageBox.Show(e.Message,Text); Close(); }
        };
        FormClosed += delegate { if (started && !worker.HasExited) worker.StandardInput.Close(); };
    }
    // DEVMODEW reports physical pixels even when desktop scaling is enabled.
    [StructLayout(LayoutKind.Explicit, Size=220)]
    struct DisplayMode {
        [FieldOffset(68)] public ushort size;
        [FieldOffset(172)] public int width;
        [FieldOffset(176)] public int height;
    }
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern bool EnumDisplaySettings(string device, int mode, ref DisplayMode info);
    Size DisplaySize() {
        var screen=Screen.FromControl(this);
        var mode=new DisplayMode { size=(ushort)Marshal.SizeOf(typeof(DisplayMode)) };
        if (EnumDisplaySettings(screen.DeviceName,-1,ref mode) && mode.width>0 && mode.height>0)
            return new Size(mode.width,mode.height);
        return screen.Bounds.Size;
    }
    void Message(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if (e.Source!=page) return;
        var data=json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(e.WebMessageAsJson);
        string op=(string)data["op"];
        switch(op) {
            case "display":
                var size=DisplaySize();
                panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {id=data["id"],result=new {width=size.Width,height=size.Height}}));
                return;
            case "play":
                var display=DisplaySize();
                var settings=(System.Collections.Generic.Dictionary<string,object>)data["settings"];
                if(!settings.ContainsKey("customSize") || !true.Equals(settings["customSize"])) {
                    settings["width"]=display.Width;
                    settings["height"]=display.Height;
                }
                break;
            case "exit": Close(); return;
            case "mini": WindowState=FormWindowState.Minimized; return;
            case "fullscreen": ToggleFullscreen(); return;
            case "maxi":
                if(fullscreen) { ToggleFullscreen(); return; }
                MaximizedBounds=Screen.FromControl(this).WorkingArea;
                WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;
                return;
            case "import":
            case "export":
            case "java":
                using (FileDialog dialog=op=="export"?(FileDialog)new SaveFileDialog():new OpenFileDialog()) {
                    dialog.Filter = op=="java"?"Java|java.exe;javaw.exe":op=="export"?"UglyCraft (*.zip)|*.zip":"Modrinth, CurseForge, FTB, UglyCraft|*.mrpack;*.zip;*.json";
                    if (op=="export") dialog.FileName="UglyCraft.zip";
                    bool ok=dialog.ShowDialog(this)==DialogResult.OK;
                    if(!ok || op=="java"){
                        panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { id=data["id"], result=ok?dialog.FileName:"" }));
                        return;
                    }
                    data["path"]=dialog.FileName;
                }
                break;
            case "folderImport":
                using(var dialog=new FolderBrowserDialog()){
                    dialog.Description="Выберите папку сборки с подпапкой mods";
                    if(dialog.ShowDialog(this)!=DialogResult.OK) {
                        panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {id=data["id"],result=""}));
                        return;
                    }
                    data["path"]=dialog.SelectedPath;
                }
                break;
        }
        if(worker.HasExited) {
            panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {id=data["id"],error="Перезапустите лаунчер. Служба запуска остановлена."}));
            return;
        }
        byte[] bytes=Encoding.UTF8.GetBytes(json.Serialize(data)+"\n");
        worker.StandardInput.BaseStream.Write(bytes,0,bytes.Length);
        worker.StandardInput.BaseStream.Flush();
    }
}

