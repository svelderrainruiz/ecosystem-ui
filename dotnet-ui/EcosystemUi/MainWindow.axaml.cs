using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Styling;
using Avalonia.VisualTree;
using Avalonia.Threading;
using EcosystemUi.Contracts;
using EcosystemUi.Coordinators;
using EcosystemUi.Facts;
using EcosystemUi.Room;

namespace EcosystemUi;

/** The control room (plans/control-room-design.md): Zone State, Zone Queue, Zone Decisions, Zone Control and the Details drawer; every value is a quantity or a state word, and every action leaves a receipt. */
public partial class MainWindow : Window
{
    private readonly string _version;
    private readonly string _opsHome;
    private readonly DispatcherTimer _frameTimer = new() { Interval = TimeSpan.FromSeconds(10) };
    private readonly DispatcherTimer _metricsTimer = new() { Interval = TimeSpan.FromSeconds(2) };
    private readonly DispatcherTimer _sessionsTimer = new() { Interval = TimeSpan.FromSeconds(5) };
    private readonly DispatcherTimer _ledgerTimer = new() { Interval = TimeSpan.FromSeconds(15) };
    private readonly DispatcherTimer _statusTimer = new() { Interval = TimeSpan.FromSeconds(1) };
    private readonly Dictionary<string, ModelAnswer?> _models = new();
    private readonly Dictionary<int, Receipt> _itemReceipts = new();
    private readonly Dictionary<string, Receipt> _decisionReceipts = new();
    private IReadOnlyList<MachineRecord> _machines = [];
    private IReadOnlyList<MachineState> _machineStates = [];
    private IReadOnlyList<Coordinator> _lead = [];
    private IReadOnlyList<Coordinator> _paid = [];
    private List<CopilotProcess> _copilot = [];
    private Reading? _reading;
    private LocalSample? _local;
    private GpuSample? _gpu;
    private DateTimeOffset? _frameAt;
    private LedgerReading _ledger = new(LedgerState.Missing, [], "queue file missing", 0, DateTimeOffset.Now);
    private IReadOnlyList<LeadDecision> _decisions = [];
    private string _filter = "all";
    private string? _drawerRow;
    private bool _frameBusy, _metricsBusy, _sessionsBusy, _ledgerBusy, _probing, _shutdownWorking;
    private string _defaultStatus = "";
    private string? _transientStatus;
    private DateTimeOffset _transientUntil;
    private int _gpuRefreshCount, _wideLayout = -1;

    public MainWindow(TypeCatalog catalog, string version, JsonElement? reading, string root)
    {
        _version = version;
        _opsHome = Ledgers.OpsHome(root);
        InitializeComponent();
        _machines = Machines.Load();
        _lead = Registry.Load();
        _paid = Registry.Load(Path.Combine(CoordinatorControl.OpsFolder, "coordinators-paid.json"));
        TargetBox.ItemsSource = new[] { ("lead", _lead.Count > 0), ("paid session", _paid.Count > 0) }.Where(t => t.Item2).Select(t => t.Item1).ToArray();
        if (TargetBox.SelectedIndex < 0 && TargetBox.ItemCount > 0) TargetBox.SelectedIndex = 0;
        Help(SendMessage, "Sends the message to the session chosen above; the lead reads it at its next turn.");
        Help(ApproveButton, "Approves the item of the number; the lead acts on it at its next turn.");
        Help(RejectButton, "Rejects the item of the number; the lead acts on it at its next turn.");
        Help(StartPaidButton, "Starts a session on the paid model; it is not on autopilot, only corrects models, and costs while it runs.");
        Help(ShutdownButton, "Stops the workers, then shuts down both Lenovos; the lead on this machine stays on.");
        Help(ConfirmShutdown, "Gives the shutdown order now: the Lenovo P16 first, then the older Lenovo.");
        Help(CancelShutdown, "Closes the confirmation; nothing is stopped.");
        Help(DrawerClose, "Closes the details of the row.");
        ShutdownQuestion.Text = "Shut down the Lenovo P16 and the older Lenovo? Their workers stop. The lead on this machine stays on.";
        ToolTip.SetTip(ShutdownButton, "Order: the Lenovo P16 first over its ssh alias after its virtual machines, then the older Lenovo by a run of host-restart.yml in mode shutdown on its runner. tools/shutdown_lenovos.ps1 gives both; a machine already down is reported DOWN.");
        ToolTip.SetTip(StartPaidButton, "The paid session runs on the paid model without the autopilot flag: one turn per message. The lead stays the only session on autopilot.");
        _defaultStatus = $"Facts every 10 s · requirements every 15 s · the outbox read by the lead at each turn";
        SetStatus(Palette.Brush("LampOffBrush"), _defaultStatus);

        _frameTimer.Tick += async (_, _) => await RefreshFrameAsync();
        _metricsTimer.Tick += async (_, _) => await RefreshLocalAsync();
        _sessionsTimer.Tick += async (_, _) => await RefreshSessionsAsync();
        _ledgerTimer.Tick += async (_, _) => await RefreshLedgerAsync();
        _statusTimer.Tick += (_, _) => TickStatus();
        Room.SizeChanged += (_, _) => Refit();
        Opened += async (_, _) =>
        {
            WindowState = WindowState.Maximized;
            _frameTimer.Start();
            _metricsTimer.Start();
            _sessionsTimer.Start();
            _ledgerTimer.Start();
            _statusTimer.Start();
            RenderAll();
            await Task.WhenAll(RefreshLocalAsync(), RefreshFrameAsync(), RefreshSessionsAsync(), RefreshLedgerAsync());
        };
        Closing += (_, _) =>
        {
            _frameTimer.Stop();
            _metricsTimer.Stop();
            _sessionsTimer.Stop();
            _ledgerTimer.Stop();
            _statusTimer.Stop();
        };
    }

    private static void Help(Button button, string text)
    {
        AutomationProperties.SetHelpText(button, text);
        ToolTip.SetTip(button, text);
    }

    // ----- the refreshes -----

    private async Task RefreshFrameAsync()
    {
        if (_frameBusy) return;
        _frameBusy = true;
        try
        {
            var frame = await Gateway.ReadAsync(TimeSpan.FromSeconds(6), CancellationToken.None);
            if (frame is not null && frame.Length > 0)
            {
                _reading = Reading.Parse(frame);
                _frameAt = DateTimeOffset.Now;
            }
            await ProbeModelsAsync();
            RenderMachines();
            RenderTopBar();
        }
        finally { _frameBusy = false; }
    }

    private async Task ProbeModelsAsync()
    {
        if (_probing) return;
        _probing = true;
        try
        {
            foreach (var machine in _machines)
            {
                if (machine.ModelUrl.Length == 0) continue;
                _models[machine.Name] = machine.Name == Machines.ThisMachine
                    ? await Probes.ModelAsync(machine.ModelUrl, TimeSpan.FromSeconds(3), CancellationToken.None)
                    : await Probes.ModelOverSshAsync(machine.SshAlias, machine.ModelUrl, TimeSpan.FromSeconds(4), CancellationToken.None);
            }
        }
        finally { _probing = false; }
    }

    private async Task RefreshLocalAsync()
    {
        if (_metricsBusy) return;
        _metricsBusy = true;
        try
        {
            _local = await LocalMetrics.SampleAsync(CancellationToken.None);
            if (_gpuRefreshCount++ % 5 == 0) _gpu = await Probes.GpuAsync(CancellationToken.None);
            if (_machineStates.Count > 0) RenderMachines();
        }
        finally { _metricsBusy = false; }
    }

    private async Task RefreshSessionsAsync()
    {
        if (_sessionsBusy) return;
        _sessionsBusy = true;
        try
        {
            _copilot = (await Task.Run(Processes.Copilot)).ToList();
            _lead = Registry.Load();
            _paid = Registry.Load(Path.Combine(CoordinatorControl.OpsFolder, "coordinators-paid.json"));
            RenderSessions();
            RenderTopBar();
        }
        finally { _sessionsBusy = false; }
    }

    private async Task RefreshLedgerAsync()
    {
        if (_ledgerBusy) return;
        _ledgerBusy = true;
        try
        {
            var reading = Ledgers.ReadQueue(Path.Combine(_opsHome, "requirements", "queue.jsonl"));
            _ledger = reading.State == LedgerState.Missing ? reading with { Rows = _ledger.Rows } : reading;
            _decisions = Ledgers.ReadDecisions(Path.Combine(_opsHome, "requirements", "decisions.jsonl"));
            RenderQueue();
            RenderDecisions();
        }
        finally { _ledgerBusy = false; }
    }

    private void RenderAll()
    {
        RenderMachines();
        RenderSessions();
        RenderQueue();
        RenderDecisions();
        RenderSent();
        RenderTopBar();
    }

    /** The two layouts of the design: at 2200 px and more, Queue and Control side by side; below, Queue and Decisions above Control. */
    private void Refit()
    {
        var wide = Room.Bounds.Width >= 2200 ? 1 : 0;
        if (wide == _wideLayout) return;
        _wideLayout = wide;
        Right.ColumnDefinitions = new ColumnDefinitions(wide == 1 ? "60*,40*" : "*");
        Right.RowDefinitions = new RowDefinitions(wide == 1 ? "*" : "62*,38*");
        var queue = (Grid)Right.Children[0];
        var control = (Border)Right.Children[1];
        Avalonia.Controls.Grid.SetColumn(queue, 0);
        Avalonia.Controls.Grid.SetRow(queue, 0);
        Avalonia.Controls.Grid.SetColumn(control, wide == 1 ? 1 : 0);
        Avalonia.Controls.Grid.SetRow(control, wide == 1 ? 0 : 1);
        Grid.SetRowSpan(queue, 1);
    }

    // ----- the top bar -----

    private void RenderTopBar()
    {
        var verdicts = _machineStates.Select(s => $"{s.Record.Name} {MachineWord(s)}");
        var lead = _lead.FirstOrDefault();
        var leadLive = lead is null ? [] : Live(lead, false);
        var leadModel = leadLive.Count > 0 ? LiveModel(leadLive[0]) ?? lead!.Model : lead?.Model ?? "";
        var leadText = lead is null ? "no lead in the registry" : $"lead {(leadLive.Count > 0 ? "running" : CoordinatorControl.Parked ? "parked" : "stopped")} on {leadModel}{(lead is not null && leadModel != lead.Model ? $" (registry: {lead.Model})" : "")}";
        TopBarText.Text = $"Ecosystem · {_version} · {string.Join(" · ", verdicts)} · {leadText}";
        TopBarRight.Text = $"{SentCount()} written to the outbox";
    }

    private static string MachineWord(MachineState state) => state.State.Verdict switch { 'G' => "OK", 'A' => "WARN", 'R' => "DOWN", 'S' => "STALE", _ => "NOT READ" };

    private int SentCount()
    {
        try { return Outbox.Recent(50).Count; } catch (Exception) { return 0; }
    }

    // ----- Zone State: the machines -----

    private static readonly string[] MachineColumns = ["machine", "cpu", "memory", "gpu", "disk", "model", "workers", "runner"];
    private const string MachineWidths = "200,150,200,230,130,150,140,200";

    private void RenderMachines()
    {
        var live = _lead.Sum(c => Live(c, false).Count);
        _machineStates = _machines.Select(m => MachineStates.Build(m, _reading, _local, _gpu, _models.GetValueOrDefault(m.Name), _models.TryGetValue(m.Name, out var answer) && answer is not null, DateTimeOffset.Now, _lead, live)).ToList();
        var grid = new Grid { ColumnDefinitions = new ColumnDefinitions(MachineWidths), RowDefinitions = new RowDefinitions("Auto," + string.Join(",", Enumerable.Repeat("Auto", _machineStates.Count))) };
        for (var i = 0; i < MachineColumns.Length; i++) grid.Children.Add(Head(MachineColumns[i], i));
        var row = 1;
        foreach (var state in _machineStates)
        {
            var cells = new[] { state.State, state.Cpu, state.Memory, state.Gpu, state.Disk, state.Model, state.Workers, state.Runner };
            var line = new Grid { ColumnDefinitions = new ColumnDefinitions(MachineWidths), MinHeight = 44, Cursor = new Cursor(StandardCursorType.Hand), Tag = state.Record.Name };
            line.PointerPressed += (_, _) => ToggleDrawer(state.Record.Name, Details(state));
            var machineCell = new StackPanel();
            machineCell.Children.Add(new TextBlock { Classes = { "value" }, Text = state.Record.Name, FontWeight = FontWeight.SemiBold, TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(0, 2, 8, 0) });
            machineCell.Children.Add(new TextBlock { Classes = { "muted" }, Text = state.Record.Function, TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(0, 0, 8, 2) });
            machineCell.Children.Add(new TextBlock { Classes = { "mono" }, Text = state.State.Text, Foreground = Palette.State(state.State.Verdict.ToString()), TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(0, 0, 8, 2) });
            Place(line, machineCell, 0);
            for (var i = 1; i < cells.Length; i++)
            {
                var cell = cells[i];
                var content = VerdictText(cell);
                ToolTip.SetTip(content, string.Join("\n", cell.Details));
                Place(line, content, i);
            }
            Grid.SetRow(line, row++);
            grid.Children.Add(line);
        }
        MachinesGrid.Children.Clear();
        MachinesGrid.Children.Add(grid);
        StateHead.Text = $"State · {_machineStates.Count} machines";
        StateAge.Text = _frameAt is DateTimeOffset at ? $"read {at:HH:mm:ss}" : "no reading";
    }

    private static void Place(Grid line, Control cell, int column)
    {
        Grid.SetColumn(cell, column);
        line.Children.Add(cell);
    }

    private static TextBlock Head(string text, int column)
    {
        var head = new TextBlock { Classes = { "muted" }, Text = text, Margin = new Thickness(0, 0, 8, 2) };
        Grid.SetColumn(head, column);
        Grid.SetRow(head, 0);
        return head;
    }

    /** A value cell: its lamp carries the verdict colour, the text carries the value; the lamp's word (OK, WARN, DOWN, STALE) is the accessible name. */
    private static Control VerdictText(Cell cell)
    {
        var grid = new Grid { ColumnDefinitions = new ColumnDefinitions("14,*") };
        var lamp = new Lamp { Size = 8, Fill = Palette.State(cell.Verdict.ToString()), VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(2, 0, 0, 0) };
        var text = new TextBlock { Classes = { "value" }, Text = cell.Text, VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(0, 0, 8, 0) };
        var word = cell.Verdict switch { 'G' => "OK", 'A' => "WARN", 'R' => "DOWN", 'S' => "STALE", _ => "" };
        AutomationProperties.SetName(text, word.Length > 0 ? $"{word} {cell.Text}" : cell.Text);
        Grid.SetColumn(lamp, 0);
        Grid.SetColumn(text, 1);
        grid.Children.Add(lamp);
        grid.Children.Add(text);
        return grid;
    }

    private static IReadOnlyList<string> Details(MachineState state)
    {
        var lines = new List<string> { $"{state.Record.Name} · {state.Record.Function}", $"state {state.State.Text}", $"address {(state.Record.Address.Length > 0 ? state.Record.Address : "none")}", $"ssh alias {(state.Record.SshAlias.Length > 0 ? state.Record.SshAlias : "none")}", $"runner labels {(state.Record.RunnerLabels.Length > 0 ? string.Join(", ", state.Record.RunnerLabels) : "none")}", $"model server {(state.Record.ModelUrl.Length > 0 ? state.Record.ModelUrl : "none")}" };
        foreach (var (label, cell) in new[] { ("cpu", state.Cpu), ("memory", state.Memory), ("gpu", state.Gpu), ("disk", state.Disk), ("model", state.Model), ("workers", state.Workers), ("runner", state.Runner) })
        {
            lines.Add($"{label}: {cell.Text}");
            foreach (var detail in cell.Details) lines.Add(detail.Cut(118));
        }
        return lines;
    }

    // ----- Zone State: the sessions -----

    private void RenderSessions()
    {
        SessionsPanel.Children.Clear();
        var rows = new List<(Coordinator Coordinator, bool Paid)>();
        foreach (var c in _lead) rows.Add((c, false));
        foreach (var c in _paid) rows.Add((c, true));
        var running = rows.Count(r => Live(r.Coordinator, r.Paid).Count > 0);
        SessionsHead.Text = $"Sessions · {rows.Count} · {running} running";
        if (rows.Count == 0)
        {
            SessionsPanel.Children.Add(new TextBlock { Classes = { "muted" }, Text = $"No coordinator registry at {Registry.DefaultPath}.", TextWrapping = TextWrapping.Wrap });
            return;
        }
        foreach (var (coordinator, paid) in rows)
        {
            var live = Live(coordinator, paid);
            var isRunning = live.Count > 0;
            var card = new Border { Classes = { "card" }, Padding = new Thickness(10, 8), Tag = coordinator.Name, Cursor = new Cursor(StandardCursorType.Hand) };
            var stack = new StackPanel { Orientation = Orientation.Vertical, Spacing = 6 };
            var head = new Grid { ColumnDefinitions = new ColumnDefinitions("14,*,Auto") };
            var lamp = new Lamp { Size = 8, Fill = isRunning ? Palette.Brush("PositiveBrush") : Palette.Brush("LampOffBrush"), VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(2, 0, 0, 0) };
            var name = new TextBlock { Text = coordinator.Name, FontSize = 14, FontWeight = FontWeight.SemiBold, VerticalAlignment = VerticalAlignment.Center, Foreground = Palette.Brush("TextPrimaryBrush") };
            var liveModel = live.Count > 0 ? LiveModel(live[0]) : null;
            var model = new TextBlock { Classes = { "mono" }, Text = liveModel is null || liveModel == coordinator.Model ? coordinator.Model : $"{liveModel} (registry: {coordinator.Model})", VerticalAlignment = VerticalAlignment.Center, Foreground = Palette.Brush("TextSecondaryBrush") };
            Grid.SetColumn(lamp, 0);
            Grid.SetColumn(name, 1);
            Grid.SetColumn(model, 2);
            head.Children.Add(lamp);
            head.Children.Add(name);
            head.Children.Add(model);
            var state = isRunning ? "running" : !paid && CoordinatorControl.Parked ? "parked" : "stopped";
            var last = SessionLastWrite(coordinator);
            var meta = new TextBlock { Classes = { "muted" }, Text = $"{state} · {coordinator.Title} · last write {(last is DateTimeOffset l ? l.LocalDateTime.ToString("dd MMM HH:mm", CultureInfo.InvariantCulture) : "none")}", TextTrimming = TextTrimming.CharacterEllipsis };
            var buttons = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
            var resume = new Button { Content = "Resume", Theme = UiButton(), IsEnabled = !isRunning, Classes = { "primary" } };
            resume.Click += async (_, _) => await ResumeAsync(coordinator);
            Help(resume, isRunning ? "Not available: the session is running." : $"Resumes {coordinator.Name} in its own window with its session.");
            var stop = new Button { Content = "Stop", Theme = UiButton(), IsEnabled = isRunning, Classes = { "danger" } };
            stop.Click += (_, _) => ConfirmStop(coordinator, live);
            Help(stop, isRunning ? $"Stops {coordinator.Name} and parks it: no coordinator alarm until a resume." : "Not available: the session is not running.");
            buttons.Children.Add(resume);
            buttons.Children.Add(stop);
            stack.Children.Add(head);
            stack.Children.Add(meta);
            stack.Children.Add(buttons);
            card.Child = stack;
            card.PointerPressed += (_, e) => { if (e.Source is Control source && source.FindAncestorOfType<Button>() is null) ToggleDrawer(coordinator.Name, SessionDetails(coordinator, live)); };
            SessionsPanel.Children.Add(card);
        }
    }

    private static DateTimeOffset? SessionLastWrite(Coordinator coordinator)
    {
        try
        {
            var file = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".copilot", "session-state", coordinator.Session, "events.jsonl");
            return File.Exists(file) ? new DateTimeOffset(File.GetLastWriteTime(file)) : null;
        }
        catch (Exception) { return null; }
    }

    private static IReadOnlyList<string> SessionDetails(Coordinator c, List<CopilotProcess> live)
    {
        var lines = new List<string> { $"{c.Name} · {c.Title}", $"model {c.Model}", $"session id {c.Session}" };
        lines.Add(live.Count > 0 ? $"pid {string.Join("+", live.Select(p => p.Pid.ToString(CultureInfo.InvariantCulture)))} · started {(live[0].Started is DateTime s ? s.ToString("HH:mm:ss", CultureInfo.InvariantCulture) : "unknown")}" : "no copilot process on this machine");
        return lines;
    }

    private static ControlTheme UiButton() => Application.Current!.FindResource("UiButton") as ControlTheme ?? throw new InvalidOperationException("UiButton: the button theme is not in the resources");

    /** The live copilot processes of a coordinator: the one that resumes its session, or (the lead started at sign-in) the one that carries the lead's instruction without a resume. */
    private List<CopilotProcess> Live(Coordinator coordinator, bool paid) =>
        _copilot.Where(p => IsCli(p) && (p.CommandLine.Contains($"--resume={coordinator.Session}", StringComparison.Ordinal) || (!paid && IsLeadAtSignIn(p)))).ToList();

    private static bool IsLeadAtSignIn(CopilotProcess process) => process.CommandLine.Contains("You are a coordinator session", StringComparison.Ordinal) && !process.CommandLine.Contains("--resume=", StringComparison.Ordinal);

    /** The model a live process runs on (its `--model`), or null. */
    private static string? LiveModel(CopilotProcess process)
    {
        var at = process.CommandLine.IndexOf("--model ", StringComparison.Ordinal);
        if (at < 0) return null;
        var rest = process.CommandLine[(at + 8)..].TrimStart();
        var end = rest.IndexOf(' ');
        return end < 0 ? rest : rest[..end];
    }

    private static bool IsCli(CopilotProcess process) => process.Path.Contains("GitHubCopilotCLI", StringComparison.OrdinalIgnoreCase) || process.Path.Length == 0;

    private async Task ResumeAsync(Coordinator coordinator)
    {
        SetStatus(Palette.Brush("AccentBrush"), $"Resuming {coordinator.Name}…", TimeSpan.FromSeconds(20));
        var answer = await CoordinatorControl.ResumeAsync(coordinator.Name);
        await RefreshSessionsAsync();
        SetStatus(Palette.Brush("PositiveBrush"), $"DONE · {DateTimeOffset.Now:HH:mm:ss} · {coordinator.Name} resumed: {answer.Cut(120)}", TimeSpan.FromSeconds(20));
    }

    /** The stop is confirmed in place: the card shows the question with Confirm and Cancel; Cancel shows CANCELLED and changes nothing. */
    private void ConfirmStop(Coordinator coordinator, List<CopilotProcess> live)
    {
        var card = SessionsPanel.Children.OfType<Border>().First(b => (string?)b.Tag == coordinator.Name);
        var stack = (StackPanel)card.Child!;
        var buttons = (StackPanel)stack.Children[^1];
        var confirm = new StackPanel { Orientation = Orientation.Vertical, Spacing = 6 };
        confirm.Children.Add(new TextBlock { Classes = { "secondary" }, Text = $"Stop {coordinator.Name}? Its turn ends at once and the stop is parked (no coordinator alarm until a resume).", TextWrapping = TextWrapping.Wrap });
        var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        var yes = new Button { Content = "Confirm", Classes = { "danger" }, Theme = UiButton() };
        yes.Click += async (_, _) => await StopAsync(coordinator, live);
        Help(yes, $"Stops {coordinator.Name} now and parks it.");
        var keep = new Button { Content = "Cancel", Theme = UiButton() };
        keep.Click += (_, _) =>
        {
            stack.Children[^1] = buttons;
            SetStatus(Palette.Brush("LampOffBrush"), $"CANCELLED · {DateTimeOffset.Now:HH:mm:ss} · {coordinator.Name} keeps running", TimeSpan.FromSeconds(8));
        };
        row.Children.Add(yes);
        row.Children.Add(keep);
        confirm.Children.Add(row);
        stack.Children[^1] = confirm;
    }

    private async Task StopAsync(Coordinator coordinator, List<CopilotProcess> live)
    {
        var stopped = new List<string>();
        foreach (var process in live)
        {
            try
            {
                using var target = Process.GetProcessById(process.Pid);
                target.Kill();
                stopped.Add(process.Pid.ToString(CultureInfo.InvariantCulture));
            }
            catch (Exception error) { stopped.Add($"{process.Pid}: {error.Message}"); }
        }
        var park = await CoordinatorControl.ParkAsync();
        await RefreshSessionsAsync();
        SetStatus(Palette.Brush("PositiveBrush"), $"DONE · {DateTimeOffset.Now:HH:mm:ss} · {coordinator.Name} stopped (pid {string.Join("+", stopped)}); park: {(park.Length > 0 ? park.Cut(80) : "no answer")}", TimeSpan.FromSeconds(20));
    }

    // ----- Zone Queue: the requirements -----

    private void RenderQueue()
    {
        var pending = _ledger.Count("pending");
        var working = _ledger.Count("working");
        var done = _ledger.Count("done");
        var failed = _ledger.Count("failed");
        QueueHead.Text = _ledger.State switch
        {
            LedgerState.Read => $"Requirements · {pending} pending · {working} working · {done} done · {failed} failed",
            LedgerState.Corrupt => $"Requirements · {pending} pending · {working} working · {done} done · {failed} failed · {_ledger.Error}",
            _ => $"Requirements · NOT READ: {_ledger.Error} · {(_ledger.Rows.Count > 0 ? $"{_ledger.Rows.Count} rows of the last good reading {_ledger.ReadAt:HH:mm:ss}" : "no good reading yet")}",
        };
        QueueFoot.Text = _ledger.State == LedgerState.Missing ? $"NOT READ: {_ledger.Error} · read again at the next refresh" : $"read {_ledger.ReadAt:HH:mm:ss} · {_opsHome}";
        Chips.Children.Clear();
        foreach (var chip in new[] { "all" }.Concat(Ledgers.States))
        {
            var button = new Button { Content = chip == _filter ? $"✓ {chip}" : chip, Theme = UiButton(), Padding = new Thickness(8, 2, 8, 2), MinHeight = 24, FontSize = 12, Tag = chip };
            button.Click += (_, _) => { _filter = chip; RenderQueue(); };
            AutomationProperties.SetName(button, $"Filter {chip}");
            Help(button, chip == "all" ? "Shows all requirements." : $"Shows the {chip} requirements.");
            Chips.Children.Add(button);
        }
        QueueRows.Children.Clear();
        var rows = _ledger.Rows.Where(r => _filter == "all" || r.State == _filter).OrderByDescending(r => r.Number).ToList();
        var widths = "48,*,120,110,90,80";
        var header = new Grid { ColumnDefinitions = new ColumnDefinitions(widths), MinHeight = 22 };
        foreach (var (title, column) in new[] { ("number", 0), ("requirement", 1), ("state", 2), ("worker", 3), ("model", 4), ("proposal", 5) }) header.Children.Add(Head(title, column));
        QueueRows.RowDefinitions = new RowDefinitions("Auto," + string.Join(",", Enumerable.Repeat("Auto", Math.Max(rows.Count, 1))));
        QueueRows.Children.Add(header);
        for (var i = 0; i < rows.Count; i++)
        {
            var requirement = rows[i];
            var line = new Grid { ColumnDefinitions = new ColumnDefinitions(widths), MinHeight = 28, Cursor = new Cursor(StandardCursorType.Hand) };
            line.PointerPressed += (_, _) => ToggleDrawer($"requirement {requirement.Number}", RequirementDetails(requirement));
            Place(line, new TextBlock { Classes = { "mono" }, Text = requirement.Number.ToString(CultureInfo.InvariantCulture), VerticalAlignment = VerticalAlignment.Center }, 0);
            Place(line, new TextBlock { Classes = { "value" }, Text = requirement.Text.Cut(80), VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(0, 0, 8, 0) }, 1);
            Place(line, VerdictText(new Cell($"{requirement.State} · {Age(requirement.Time)}", requirement.State switch { "done" => 'G', "working" => 'A', "failed" => 'R', _ => 'N' }, [])), 2);
            Place(line, new TextBlock { Classes = { "value" }, Text = requirement.Worker ?? "none", VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(0, 0, 8, 0) }, 3);
            Place(line, new TextBlock { Classes = { "value" }, Text = requirement.Model ?? "none", VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(0, 0, 8, 0) }, 4);
            var proposal = requirement.Run is long run ? run.ToString(CultureInfo.InvariantCulture) : _itemReceipts.TryGetValue(requirement.Number, out var sent) ? sent.Word : "—";
            Place(line, new TextBlock { Classes = { "mono" }, Text = proposal, VerticalAlignment = VerticalAlignment.Center }, 5);
            if (_itemReceipts.TryGetValue(requirement.Number, out var receipt)) ToolTip.SetTip(line, $"{receipt.Word} {receipt.At:HH:mm:ss} · {receipt.Text}");
            Grid.SetRow(line, i + 1);
            QueueRows.Children.Add(line);
        }
        if (rows.Count == 0) QueueRows.Children.Add(new TextBlock { Classes = { "muted" }, Text = _filter == "all" ? "No requirement in the ledger." : $"No {_filter} requirement.", Margin = new Thickness(0, 6) });
    }

    private static string Age(DateTimeOffset? time)
    {
        if (time is null) return "no time";
        var d = DateTimeOffset.Now - time.Value;
        return d.TotalMinutes < 90 ? $"{d.TotalMinutes:F0} min ago" : $"{d.TotalHours:F1} h ago";
    }

    private static IReadOnlyList<string> RequirementDetails(Requirement r) =>
        [$"requirement {r.Number} · {r.State}", r.Text, $"worker {r.Worker ?? "none"} · model {r.Model ?? "none"}", $"proposal (run) {(r.Run is long run ? run.ToString(CultureInfo.InvariantCulture) : "none")}", $"changed {r.Time?.ToString("dd MMM HH:mm", CultureInfo.InvariantCulture) ?? "unknown"}", r.Note ?? "no note"];

    // ----- Zone Decisions -----

    private void RenderDecisions()
    {
        var today = _decisions.Where(d => d.At.LocalDateTime.Date == DateTime.Today).ToList();
        DecisionsHead.Text = $"Decisions · {today.Count} today · the lead's, under the grants";
        DecisionsPanel.Children.Clear();
        if (today.Count == 0) DecisionsPanel.Children.Add(new TextBlock { Classes = { "muted" }, Text = "No decision today." });
        foreach (var decision in today.OrderByDescending(d => d.At).Take(12))
        {
            var key = decision.Id.Length > 0 ? decision.Id : decision.At.Ticks.ToString(CultureInfo.InvariantCulture);
            var line = new Grid { ColumnDefinitions = new ColumnDefinitions("56,*,40,64"), MinHeight = 24 };
            Place(line, new TextBlock { Classes = { "mono" }, Text = decision.At.ToLocalTime().ToString("HH:mm", CultureInfo.InvariantCulture), VerticalAlignment = VerticalAlignment.Center }, 0);
            var text = new TextBlock { Classes = { "value" }, Text = decision.Decision.Cut(80), VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(0, 0, 8, 0) };
            ToolTip.SetTip(text, decision.Decision);
            Place(line, text, 1);
            Place(line, new TextBlock { Classes = { "mono" }, Text = decision.Grant, VerticalAlignment = VerticalAlignment.Center, Foreground = Palette.Brush("TextMutedBrush") }, 2);
            var revert = new Button { Content = _decisionReceipts.TryGetValue(key, out var shown) ? shown.Word : "Revert", Theme = UiButton(), Padding = new Thickness(8, 1, 8, 1), MinHeight = 22, FontSize = 12, IsEnabled = !_decisionReceipts.ContainsKey(key) };
            revert.Click += (_, _) =>
            {
                var written = Write("reject", $"decision {key}", "");
                var receipt = written is null ? new Receipt(ReceiptState.Failed, DateTimeOffset.Now, "the outbox is not writable") : new Receipt(ReceiptState.Sent, DateTimeOffset.Now, $"revert of decision {key} written to the outbox");
                _decisionReceipts[key] = receipt;
                RenderDecisions();
            };
            Help(revert, "Sends the lead an order to undo this decision.");
            Place(line, revert, 3);
            DecisionsPanel.Children.Add(line);
        }
    }

    // ----- Zone Control -----

    private void SendMessage_Click(object? sender, RoutedEventArgs e)
    {
        var target = TargetBox.SelectedItem?.ToString() ?? "lead";
        var text = MessageBox?.Text ?? "";
        if (Write("message", text.Length > 0 ? $"{target}: {text}" : "", "The message is empty.") is not null && MessageBox is not null) MessageBox.Text = "";
    }

    private void MessageBox_KeyDown(object? sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && (e.KeyModifiers & KeyModifiers.Control) != 0)
        {
            e.Handled = true;
            SendMessage_Click(sender, e);
        }
    }

    private void Approve_Click(object? sender, RoutedEventArgs e) => Decide("approve");

    private void Reject_Click(object? sender, RoutedEventArgs e) => Decide("reject");

    private void Decide(string kind)
    {
        var number = (NumberBox?.Text ?? "").Trim();
        if (!int.TryParse(number, NumberStyles.None, CultureInfo.InvariantCulture, out var value)) { SetStatus(Palette.Brush("NegativeBrush"), "The item number is not a number.", TimeSpan.FromSeconds(6)); return; }
        if (Write(kind, number, "The item is empty.") is not null)
        {
            _itemReceipts[value] = new Receipt(ReceiptState.Sent, DateTimeOffset.Now, $"{kind} {value}");
            NumberBox!.Text = "";
            RenderQueue();
        }
    }

    private async void StartPaid_Click(object? sender, RoutedEventArgs e)
    {
        StartPaidButton.IsEnabled = false;
        PaidReceiptHost.Content = ReceiptView.Build(new Receipt(ReceiptState.Working, DateTimeOffset.Now, "launcher started"));
        var receipt = await Actions.StartPaidAsync(_opsHome, _paid, CancellationToken.None);
        PaidReceiptHost.Content = ReceiptView.Build(receipt);
        StartPaidButton.IsEnabled = true;
        await RefreshSessionsAsync();
    }

    private void Shutdown_Click(object? sender, RoutedEventArgs e)
    {
        ShutdownConfirm.IsVisible = true;
        ShutdownButton.IsEnabled = false;
        ShutdownReceipts.Children.Clear();
    }

    private void CancelShutdown_Click(object? sender, RoutedEventArgs e)
    {
        ShutdownConfirm.IsVisible = false;
        ShutdownButton.IsEnabled = true;
        ShutdownReceipts.Children.Clear();
        ShutdownReceipts.Children.Add(ReceiptView.Build(new Receipt(ReceiptState.Cancelled, DateTimeOffset.Now, "shutdown not ordered")));
    }

    private async void ConfirmShutdown_Click(object? sender, RoutedEventArgs e)
    {
        if (_shutdownWorking) return;
        var working = _ledger.Count("working");
        if (working > 0)
        {
            CancelShutdown_Click(sender, e);
            ShutdownReceipts.Children.Clear();
            ShutdownReceipts.Children.Add(ReceiptView.Build(new Receipt(ReceiptState.Failed, DateTimeOffset.Now, $"refused: {working} requirement(s) working; wait for their proposal")));
            return;
        }
        _shutdownWorking = true;
        ShutdownConfirm.IsVisible = false;
        ShutdownButton.IsEnabled = false;
        ShutdownReceipts.Children.Clear();
        ShutdownReceipts.Children.Add(ReceiptView.Build(new Receipt(ReceiptState.Working, DateTimeOffset.Now, "order given to tools/shutdown_lenovos.ps1")));
        try
        {
            var receipts = await Actions.ShutdownAsync(_opsHome, CancellationToken.None);
            ShutdownReceipts.Children.Clear();
            foreach (var receipt in receipts) ShutdownReceipts.Children.Add(ReceiptView.Build(receipt));
        }
        finally
        {
            _shutdownWorking = false;
            ShutdownButton.IsEnabled = true;
        }
    }

    private Receipt? Write(string kind, string? text, string emptyMessage)
    {
        var subject = (text ?? "").Trim();
        if (subject.Length == 0)
        {
            SetStatus(Palette.Brush("NegativeBrush"), emptyMessage, TimeSpan.FromSeconds(6));
            return null;
        }
        try
        {
            Outbox.Write(kind, subject, _version);
            RenderSent();
            var receipt = new Receipt(ReceiptState.Sent, DateTimeOffset.Now, $"{kind} {subject.Cut(60)} written to the outbox");
            SetStatus(Palette.Brush("PositiveBrush"), $"SENT · {receipt.At:HH:mm:ss} · {receipt.Text}; the lead reads it at the start of its next turn.", TimeSpan.FromSeconds(20));
            return receipt;
        }
        catch (Exception error)
        {
            SetStatus(Palette.Brush("NegativeBrush"), $"FAILED · {DateTimeOffset.Now:HH:mm:ss} · the outbox is not writable: {error.Message}", TimeSpan.FromSeconds(20));
            return null;
        }
    }

    private void RenderSent()
    {
        SentPanel.Children.Clear();
        IReadOnlyList<Outbox.SentLine> lines;
        try { lines = Outbox.Recent(5); } catch (Exception) { lines = Array.Empty<Outbox.SentLine>(); }
        if (lines.Count == 0)
        {
            SentPanel.Children.Add(new TextBlock { Classes = { "muted" }, Text = "Nothing written yet." });
            return;
        }
        foreach (var line in lines)
        {
            var text = $"{(line.At is DateTimeOffset at ? at.ToLocalTime().ToString("HH:mm:ss", CultureInfo.InvariantCulture) : "--:--:--")} {line.Kind} {line.Subject}";
            var block = new TextBlock { Classes = { "mono" }, Text = text.Cut(90), TextTrimming = TextTrimming.CharacterEllipsis };
            ToolTip.SetTip(block, text);
            SentPanel.Children.Add(block);
        }
    }

    // ----- the Details drawer -----

    private void ToggleDrawer(string row, IReadOnlyList<string> lines)
    {
        if (_drawerRow == row)
        {
            CloseDrawer();
            return;
        }
        _drawerRow = row;
        DrawerTitle.Text = row;
        DrawerLines.Children.Clear();
        foreach (var line in lines) DrawerLines.Children.Add(new TextBlock { Classes = { "secondary" }, Text = line.Cut(120), TextWrapping = TextWrapping.Wrap });
        Drawer.IsVisible = true;
    }

    private void CloseDrawer()
    {
        _drawerRow = null;
        Drawer.IsVisible = false;
    }

    private void DrawerClose_Click(object? sender, RoutedEventArgs e) => CloseDrawer();

    protected override void OnKeyDown(KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            if (Drawer.IsVisible) { CloseDrawer(); e.Handled = true; }
            else if (ShutdownConfirm.IsVisible) { CancelShutdown_Click(this, e); e.Handled = true; }
        }
        base.OnKeyDown(e);
    }

    // ----- the status bar -----

    private void SetStatus(IBrush? lamp, string text, TimeSpan? hold = null)
    {
        StatusLamp.Fill = lamp;
        StatusText.Text = text;
        _transientStatus = hold is null ? null : text;
        _transientUntil = hold is null ? DateTimeOffset.MinValue : DateTimeOffset.Now + hold.Value;
    }

    private void TickStatus()
    {
        if (_transientStatus is not null && DateTimeOffset.Now >= _transientUntil)
        {
            _transientStatus = null;
            SetStatus(Palette.Letter(_reading?.Letter ?? ""), _defaultStatus);
        }
    }
}

internal static class StringCut
{
    public static string Cut(this string text, int length) => text.Length <= length ? text : text[..(length - 1)] + "…";
}
