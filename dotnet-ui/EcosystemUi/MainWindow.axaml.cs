using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Documents;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Styling;
using Avalonia.Threading;
using EcosystemUi.Contracts;
using EcosystemUi.Coordinators;
using EcosystemUi.Facts;

namespace EcosystemUi;

/** The control room: the live Reading (the facts of the machines and the repository, typed as quantities), the coordinators with their controls, and the channel to the lead. */
public partial class MainWindow : Window
{
    private readonly string _version;
    private readonly int _typeCount;
    private readonly DispatcherTimer _readingTimer = new() { Interval = TimeSpan.FromSeconds(10) };
    private readonly DispatcherTimer _metricsTimer = new() { Interval = TimeSpan.FromSeconds(2) };
    private readonly DispatcherTimer _coordinatorTimer = new() { Interval = TimeSpan.FromSeconds(5) };
    private readonly DispatcherTimer _statusTimer = new() { Interval = TimeSpan.FromSeconds(1) };
    private readonly Dictionary<string, (TextBlock Value, Lamp Lamp)> _local = new();
    private readonly Dictionary<string, (string Text, string Brush)> _localLast = new();
    private readonly List<CopilotProcess> _copilot = new();
    private int _columns;
    private string? _lastFrame;
    private Reading? _reading;
    private DateTimeOffset? _lastAnswer;
    private string _defaultStatus;
    private string? _transientStatus;
    private DateTimeOffset _transientUntil;
    private bool _readingBusy, _metricsBusy, _coordinatorBusy;

    public MainWindow(TypeCatalog catalog, string version, JsonElement? reading)
    {
        _version = version;
        _typeCount = catalog.Types.Count;
        _defaultStatus = $"{_typeCount} type definitions form the Reading; its facts come from the status gateway on 127.0.0.1:{Gateway.Port}.";
        InitializeComponent();
        VersionText.Text = version;
        MachineText.Text = Environment.MachineName;
        BannerState.Text = "No reading";
        BannerWhy.Text = $"The status gateway is not listening on 127.0.0.1:{Gateway.Port} yet. It serves the facts of the machines and the repository; the status panel starts it at sign-in.";
        BannerTaken.Text = "";
        BannerAge.Text = "";
        HeadReading.Text = "waiting for the first reading";
        RenderSent();
        SetStatus(Palette.Brush("LampOffBrush"), _defaultStatus);

        _readingTimer.Tick += async (_, _) => await RefreshReadingAsync();
        _metricsTimer.Tick += async (_, _) => await RefreshLocalAsync();
        _coordinatorTimer.Tick += async (_, _) => await RefreshCoordinatorsAsync();
        _statusTimer.Tick += (_, _) => TickStatus();
        Columns.SizeChanged += (_, _) => RefitColumns();
        Opened += async (_, _) =>
        {
            _readingTimer.Start();
            _metricsTimer.Start();
            _coordinatorTimer.Start();
            _statusTimer.Start();
            await Task.WhenAll(RefreshLocalAsync(), RefreshReadingAsync(), RefreshCoordinatorsAsync());
        };
        Activated += (_, _) => RenderSent();
        Closing += (_, _) =>
        {
            _readingTimer.Stop();
            _metricsTimer.Stop();
            _coordinatorTimer.Stop();
            _statusTimer.Stop();
        };
    }

    // ----- the reading of the gateway -----

    private async Task RefreshReadingAsync()
    {
        if (_readingBusy) return;
        _readingBusy = true;
        try
        {
            var frame = await Gateway.ReadAsync(TimeSpan.FromSeconds(4), CancellationToken.None);
            if (frame is not null && frame.Length > 0)
            {
                _lastAnswer = DateTimeOffset.Now;
                if (frame != _lastFrame)
                {
                    _lastFrame = frame;
                    _reading = Reading.Parse(frame);
                    RenderReading(_reading);
                }
            }
            RenderAge();
        }
        finally { _readingBusy = false; }
    }

    private void RenderReading(Reading reading)
    {
        BannerLamp.Fill = Palette.Letter(reading.Letter);
        BannerState.Text = reading.StateWord;
        BannerWhy.Text = reading.Why;
        HeadLamp.Fill = Palette.Letter(reading.Letter);
        BannerHealth.Text = reading.GroupsTotal > 0 ? $"{reading.GroupsRead} of {reading.GroupsTotal} fact groups read · {reading.Seconds} s · script exit {reading.ExitCode}" : "";
        var change = reading.Change;
        BannerChange.Text = !change.Read ? change.Reason : change.Changed == 0 ? $"no change in {change.Watched} watched facts since the last run" : $"{change.Changed} fact(s) changed since the last run{(change.Since.Length > 0 ? $" ({change.Since})" : "")}";
        ToolTip.SetTip(BannerChange, string.Join("\n", change.Entries.Select(e => $"{e.Name}: {e.Before} -> {e.After}")));
        BannerTaken.Text = reading.Taken is null ? "" : $"taken {reading.Taken}";
        HeadReading.Text = reading.Taken is null ? "no reading yet" : $"taken {reading.Taken}";
        RenderGroups(reading);
    }

    private static int ColumnCount(double width) => Math.Clamp((int)(width / 440), 1, 5);

    private void RefitColumns()
    {
        if (_reading is null) return;
        var width = Columns.Bounds.Width > 0 ? Columns.Bounds.Width : ClientSize.Width - 380;
        if (ColumnCount(width) != _columns) RenderReading(_reading);
    }

    /** Lays the cards out in columns by the width of the window: the laptop first, then one card per group of the frame, in the order of the frame, each on the shortest column. */
    private void RenderGroups(Reading reading)
    {
        var width = Columns.Bounds.Width > 0 ? Columns.Bounds.Width : ClientSize.Width - 380;
        _columns = ColumnCount(width);
        Columns.ColumnDefinitions = new ColumnDefinitions(string.Join(",", Enumerable.Repeat("*", _columns)));
        Columns.Children.Clear();
        var columns = new List<StackPanel>();
        var heights = new List<double>();
        for (var i = 0; i < _columns; i++)
        {
            var panel = new StackPanel { Orientation = Orientation.Vertical, Margin = new Thickness(i == 0 ? 0 : 12, 0, 0, 0) };
            columns.Add(panel);
            heights.Add(0);
            Grid.SetColumn(panel, i);
            Columns.Children.Add(panel);
        }

        var groups = new List<(string Name, List<FactRow> Facts)>();
        foreach (var fact in reading.Facts)
        {
            if (groups.Count > 0 && groups[^1].Name == fact.Group) groups[^1].Facts.Add(fact);
            else groups.Add((fact.Group, new List<FactRow> { fact }));
        }

        var localCard = BuildLocalCard();
        Place(localCard, 28 * 6);
        foreach (var (name, facts) in groups)
        {
            var worst = facts.Count == 0 ? 'N' : Worst(facts);
            var note = reading.Answers.TryGetValue(name, out var answer) ? $"last answer {answer}" : null;
            var card = Card(name, note, Palette.State(worst.ToString()), worst);
            var stack = (StackPanel)card.Child!;
            foreach (var fact in facts) AddFactRow(stack, fact);
            Place(card, 30 + 26.0 * facts.Count);
        }

        if (reading.Change.Read && reading.Change.Entries.Count > 0)
        {
            var changes = reading.Change.Entries;
            var card = Card($"Changes since the last run ({changes.Count})", reading.Change.Since.Length > 0 ? reading.Change.Since : null, Palette.Brush("AmberBrush"), 'A');
            var stack = (StackPanel)card.Child!;
            foreach (var entry in changes) AddChangeRow(stack, entry);
            Place(card, 30 + 24.0 * changes.Count);
        }

        void Place(Border card, double height)
        {
            var shortest = heights.IndexOf(heights.Min());
            columns[shortest].Children.Add(card);
            heights[shortest] += height;
        }
    }

    private static int Rank(char state) => state switch { 'R' => 3, 'A' => 2, 'G' => 1, _ => 0 };

    private static char Worst(IEnumerable<FactRow> facts) => facts.Max(f => Rank(f.State)) switch { 3 => 'R', 2 => 'A', 1 => 'G', _ => 'N' };

    /** A card of a group: its lamp and title, the note of the group at the right (full text in the tooltip). */
    private static Border Card(string title, string? note, IBrush? lampBrush, char state)
    {
        var head = new Grid { ColumnDefinitions = new ColumnDefinitions(note is null ? "18,*" : "18,*,Auto"), MinHeight = 26 };
        var lamp = new Lamp { Size = 8, Ring = true, Fill = lampBrush, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(2, 0, 0, 0) };
        var titleBlock = new TextBlock { Classes = { "h2" }, Text = title, VerticalAlignment = VerticalAlignment.Center };
        Grid.SetColumn(lamp, 0);
        Grid.SetColumn(titleBlock, 1);
        head.Children.Add(lamp);
        head.Children.Add(titleBlock);
        if (note is not null)
        {
            var noteBlock = new TextBlock { Classes = { "muted" }, Text = note, VerticalAlignment = VerticalAlignment.Center, MaxWidth = 260, TextTrimming = TextTrimming.CharacterEllipsis };
            ToolTip.SetTip(noteBlock, note);
            Grid.SetColumn(noteBlock, 2);
            head.Children.Add(noteBlock);
        }
        var stack = new StackPanel { Orientation = Orientation.Vertical, Spacing = 2, Children = { head } };
        return new Border { Classes = { "card" }, Child = stack, Margin = new Thickness(0, 0, 0, 10) };
    }

    /** One fact as a typed row: the lamp, the name, then a chip per measured quantity (value, unit, key, its ceiling when the fact states one) and the remaining text, one line, cut at the width (the full text in the tooltip). */
    private void AddFactRow(StackPanel stack, FactRow fact)
    {
        var grid = new Grid { ColumnDefinitions = new ColumnDefinitions("16,150,*"), MinHeight = 24, Margin = new Thickness(0, 1, 0, 1) };
        var lamp = new Lamp { Size = 8, Fill = Palette.State(fact.State.ToString()), VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(2, 0, 0, 0) };
        var name = new TextBlock { Classes = { "secondary" }, Text = fact.Name, VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis };
        var flow = new WrapPanel { Orientation = Orientation.Horizontal };
        var residue = new List<string>();
        foreach (var entry in fact.Entries)
        {
            if (entry.Quantity.Unit == Unit.None) residue.Add(entry.Quantity.Text);
            else flow.Children.Add(Chip(entry));
        }
        if (residue.Count > 0)
        {
            var text = new TextBlock { Classes = { "secondary" }, Text = string.Join("; ", residue), VerticalAlignment = VerticalAlignment.Center, MaxWidth = 600, TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(0, 0, 6, 0) };
            ToolTip.SetTip(text, string.Join("\n", residue));
            flow.Children.Add(text);
        }
        ToolTip.SetTip(grid, fact.Description.Length > 0 ? $"{fact.Name} ({fact.Description})\n{fact.Text}" : $"{fact.Name}\n{fact.Text}");
        Grid.SetColumn(lamp, 0);
        Grid.SetColumn(name, 1);
        Grid.SetColumn(flow, 2);
        grid.Children.Add(lamp);
        grid.Children.Add(name);
        grid.Children.Add(flow);
        stack.Children.Add(grid);
    }

    /** A measured quantity as a chip: the value, its unit, its key, and its ceiling (limit) in amber. */
    private static Control Chip(Entry entry)
    {
        var block = new TextBlock { Classes = { "mono" }, FontSize = 13, VerticalAlignment = VerticalAlignment.Center };
        block.Inlines!.Add(new Run(Reading.NumberText(entry.Quantity.Value)) { FontWeight = FontWeight.SemiBold, Foreground = Palette.Brush("TextPrimaryBrush") });
        block.Inlines.Add(new Run(" " + Reading.UnitText(entry.Quantity.Unit)) { Foreground = Palette.Brush("TextMutedBrush") });
        if (entry.Key.Length > 0) block.Inlines.Add(new Run(" " + entry.Key) { Foreground = Palette.Brush("TextSecondaryBrush") });
        if (entry.Limit.Kind != LimitKind.None) block.Inlines.Add(new Run($"  ≤ {Reading.NumberText(entry.Limit.Value)} {Reading.UnitText(entry.Limit.Unit)}") { Foreground = Palette.Brush("AmberBrush") });
        ToolTip.SetTip(block, entry.Quantity.Text);
        return new Border { Background = Palette.Brush("RaisedBrush"), CornerRadius = new CornerRadius(4), Padding = new Thickness(6, 1, 6, 2), Child = block };
    }

    private static void AddChangeRow(StackPanel stack, ChangeEntry entry)
    {
        var block = new TextBlock { Classes = { "secondary" }, MinHeight = 22, VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis };
        block.Inlines!.Add(new Run(entry.Name + "  ") { Foreground = Palette.Brush("TextSecondaryBrush") });
        block.Inlines.Add(new Run(entry.After) { Foreground = Palette.Brush("TextPrimaryBrush") });
        ToolTip.SetTip(block, $"{entry.Name}: {entry.Before} -> {entry.After}");
        stack.Children.Add(new Border { Child = block, Margin = new Thickness(18, 1, 0, 1) });
    }

    private void RenderAge()
    {
        if (_reading is null) { BannerAge.Text = ""; return; }
        var age = _reading.AgeSeconds;
        var ageText = age is null ? "" : $"age {AgeText(age.Value)}";
        BannerAge.Text = _lastAnswer is null ? ageText : $"{ageText}{(ageText.Length > 0 ? " · " : "")}answered {_lastAnswer:HH:mm:ss}";
        if (_reading.Taken is null) BannerAge.Text = _lastAnswer is null ? "" : $"answered {_lastAnswer:HH:mm:ss}";
    }

    private static string AgeText(double seconds) => seconds < 60 ? $"{seconds:F0} s" : seconds < 3600 ? $"{seconds / 60:F0} min" : $"{seconds / 3600:F1} h";

    // ----- the laptop itself -----

    /** The card is rebuilt at every reading (a control has one parent); it shows the last measured values. */
    private Border BuildLocalCard()
    {
        _local.Clear();
        var card = Card($"This laptop ({Environment.MachineName})", null, Palette.Brush("PositiveBrush"), 'G');
        var stack = (StackPanel)card.Child!;
        foreach (var key in new[] { "cpu", "memory", "disk", "uptime", "power" })
        {
            var grid = new Grid { ColumnDefinitions = new ColumnDefinitions("16,100,*"), MinHeight = 24, Margin = new Thickness(0, 1, 0, 1) };
            var lamp = new Lamp { Size = 8, Fill = Palette.Brush(_localLast.TryGetValue(key, out var lastBrush) ? lastBrush.Brush : "LampOffBrush"), VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(2, 0, 0, 0) };
            var label = new TextBlock { Classes = { "secondary" }, Text = key, VerticalAlignment = VerticalAlignment.Center };
            var value = new TextBlock { Classes = { "value", "monospace" }, Text = _localLast.TryGetValue(key, out var last) ? last.Text : "measuring", VerticalAlignment = VerticalAlignment.Center };
            Grid.SetColumn(lamp, 0);
            Grid.SetColumn(label, 1);
            Grid.SetColumn(value, 2);
            grid.Children.Add(lamp);
            grid.Children.Add(label);
            grid.Children.Add(value);
            stack.Children.Add(grid);
            _local[key] = (value, lamp);
        }
        return card;
    }

    private async Task RefreshLocalAsync()
    {
        if (_metricsBusy) return;
        _metricsBusy = true;
        try
        {
            var sample = await LocalMetrics.SampleAsync(CancellationToken.None);
            if (sample.CpuPercent is double cpu) Set("cpu", $"{cpu:F0} % load", cpu >= 90 ? "NegativeBrush" : cpu >= 70 ? "AmberBrush" : "PositiveBrush");
            if (sample.MemoryUsedGb is double used && sample.MemoryTotalGb is double total)
            {
                var percent = 100 * used / total;
                Set("memory", $"{used:F1} / {total:F1} GB used ({percent:F0} %)", percent >= 92 ? "NegativeBrush" : percent >= 85 ? "AmberBrush" : "PositiveBrush");
            }
            if (sample.Disk is string disk) Set("disk", disk, "PositiveBrush");
            if (sample.Uptime is TimeSpan up) Set("uptime", UpText(up), "LampOffBrush");
            if (sample.Power is string power) Set("power", power, "LampOffBrush");
        }
        finally { _metricsBusy = false; }
    }

    private void Set(string key, string text, string brush)
    {
        if (!_local.TryGetValue(key, out var cell)) return;
        _localLast[key] = (text, brush);
        cell.Value.Text = text;
        cell.Lamp.Fill = Palette.Brush(brush);
    }

    private static string UpText(TimeSpan up) => up.TotalHours >= 24 ? $"{(int)up.TotalDays} d {up.Hours} h" : $"{(int)up.TotalHours} h {up.Minutes} min";


    // ----- the coordinators -----

    private async Task RefreshCoordinatorsAsync()
    {
        if (_coordinatorBusy) return;
        _coordinatorBusy = true;
        try
        {
            _copilot.Clear();
            _copilot.AddRange(await Task.Run(Processes.Copilot));
            RenderCoordinators();
        }
        finally { _coordinatorBusy = false; }
    }

    private static bool IsCli(CopilotProcess process) => process.Path.Contains("GitHubCopilotCLI", StringComparison.OrdinalIgnoreCase) || process.Path.Length == 0;

    private static ControlTheme UiButton() => Application.Current!.FindResource("UiButton") as ControlTheme ?? throw new InvalidOperationException("UiButton: the button theme is not in the resources");

    private List<CopilotProcess> Live(Coordinator coordinator, int registryCount) =>
        _copilot.Where(p => IsCli(p) && (p.CommandLine.Contains($"--resume={coordinator.Session}", StringComparison.Ordinal) || (registryCount == 1 && coordinator.Model.Length > 0 && p.CommandLine.Contains($"--model {coordinator.Model}", StringComparison.Ordinal)))).ToList();

    private void RenderCoordinators()
    {
        CoordinatorPanel.Children.Clear();
        var registry = Registry.Load();
        ParkText.Text = CoordinatorControl.Parked ? "Parked: the workstation watch raises no coordinator alarm until a resume." : "";
        if (registry.Count == 0)
        {
            CoordinatorPanel.Children.Add(new TextBlock { Classes = { "muted" }, Text = $"No coordinator registry at {Registry.DefaultPath}.", TextWrapping = TextWrapping.Wrap });
            return;
        }
        foreach (var coordinator in registry)
        {
            var live = Live(coordinator, registry.Count);
            var card = new Border { Classes = { "card" } };
            var stack = new StackPanel { Orientation = Orientation.Vertical, Spacing = 8 };
            var head = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 10 };
            head.Children.Add(new TextBlock { Text = coordinator.Name, FontSize = 15, FontWeight = FontWeight.SemiBold, Foreground = Palette.Brush("TextPrimaryBrush") });
            head.Children.Add(new TextBlock { Classes = { "mono" }, Text = coordinator.Model, VerticalAlignment = VerticalAlignment.Center });
            stack.Children.Add(head);
            stack.Children.Add(new TextBlock { Classes = { "secondary" }, Text = coordinator.Title, TextWrapping = TextWrapping.Wrap });

            var meta = new TextBlock { Classes = { "mono" }, TextWrapping = TextWrapping.Wrap };
            var sessionFile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".copilot", "session-state", coordinator.Session, "events.jsonl");
            string sessionText;
            try { sessionText = $"session {coordinator.Session[..Math.Min(8, coordinator.Session.Length)]} · last write {File.GetLastWriteTime(sessionFile):dd MMM HH:mm}"; }
            catch (Exception) { sessionText = coordinator.Session.Length > 0 ? $"session {coordinator.Session[..Math.Min(8, coordinator.Session.Length)]} · no session folder" : "no session in the registry"; }
            if (live.Count > 0)
            {
                var first = live[0];
                meta.Inlines!.Add(new Run($"copilot pid {string.Join("+", live.Select(p => p.Pid.ToString(CultureInfo.InvariantCulture)))}{(first.Started is DateTime started ? $" · started {started:HH:mm:ss}" : "")}") { Foreground = Palette.Brush("TextPrimaryBrush") });
                meta.Inlines.Add(new LineBreak());
                meta.Inlines.Add(new Run(sessionText) { Foreground = Palette.Brush("TextMutedBrush") });
            }
            else meta.Inlines!.Add(new Run($"no copilot process on this laptop · {sessionText}") { Foreground = Palette.Brush("TextMutedBrush") });
            stack.Children.Add(meta);

            var buttons = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
            var resume = new Button { Content = "Resume", Theme = UiButton(), IsEnabled = live.Count == 0 };
            resume.Classes.Add("primary");
            resume.Click += async (_, _) => await ActAsync($"Resume {coordinator.Name}: " + await CoordinatorControl.ResumeAsync(coordinator.Name));
            var stop = new Button { Content = "Stop", IsEnabled = live.Count > 0, Classes = { "danger" } };
            stop.Click += (_, _) => ConfirmStop(coordinator, live, stack, buttons);
            buttons.Children.Add(resume);
            buttons.Children.Add(stop);
            stack.Children.Add(buttons);
            card.Child = stack;
            CoordinatorPanel.Children.Add(card);
        }
    }

    private void ConfirmStop(Coordinator coordinator, List<CopilotProcess> live, StackPanel stack, StackPanel buttons)
    {
        var index = stack.Children.IndexOf(buttons);
        var confirm = new StackPanel { Orientation = Orientation.Vertical, Spacing = 8 };
        confirm.Children.Add(new TextBlock { Classes = { "secondary" }, Text = $"Stop {coordinator.Name} on this laptop? Its turn ends at once and the stop is parked (no coordinator alarm until a resume).", TextWrapping = TextWrapping.Wrap });
        var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        var yes = new Button { Content = "Yes, stop it", Classes = { "danger" }, Theme = UiButton() };
        yes.Click += async (_, _) => await StopAsync(coordinator, live);
        var keep = new Button { Content = "Keep it", Theme = UiButton() };
        keep.Click += (_, _) => stack.Children[index] = buttons;
        row.Children.Add(yes);
        row.Children.Add(keep);
        confirm.Children.Add(row);
        stack.Children[index] = confirm;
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
        var parkText = park.Length > 0 ? park : "no answer";
        await ActAsync($"Stopped {coordinator.Name} (pid {string.Join("+", stopped)}); park: {parkText}");
    }

    private async Task ActAsync(string text)
    {
        SetStatus(Palette.Brush("AccentBrush"), text, TimeSpan.FromSeconds(20));
        await RefreshCoordinatorsAsync();
    }

    // ----- the channel to the lead -----

    private void OrderBox_KeyDown(object? sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && (e.KeyModifiers & KeyModifiers.Control) != 0)
        {
            e.Handled = true;
            SendOrder();
        }
    }

    private void SendOrder_Click(object? sender, RoutedEventArgs e) => SendOrder();

    private void SendOrder()
    {
        if (Write("message", OrderBox.Text, "The order is empty.")) OrderBox.Text = "";
    }

    private void ItemBox_KeyDown(object? sender, KeyEventArgs e) { }

    private void Approve_Click(object? sender, RoutedEventArgs e)
    {
        if (Write("approve", ItemBox.Text, "The item is empty.")) ItemBox.Text = "";
    }

    private void Reject_Click(object? sender, RoutedEventArgs e)
    {
        if (Write("reject", ItemBox.Text, "The item is empty.")) ItemBox.Text = "";
    }

    private bool Write(string kind, string? text, string emptyMessage)
    {
        var subject = (text ?? "").Trim();
        if (subject.Length == 0)
        {
            SetStatus(Palette.Brush("NegativeBrush"), emptyMessage, TimeSpan.FromSeconds(6));
            return false;
        }
        try
        {
            Outbox.Write(kind, subject, _version);
            RenderSent();
            SetStatus(Palette.Brush("PositiveBrush"), $"Written to the outbox at {DateTimeOffset.Now:HH:mm:ss zzz} as {kind}; the lead reads it at the start of its next turn.", TimeSpan.FromSeconds(20));
            return true;
        }
        catch (Exception error)
        {
            SetStatus(Palette.Brush("NegativeBrush"), $"The outbox is not writable: {error.Message}", TimeSpan.FromSeconds(20));
            return false;
        }
    }

    private void RenderSent()
    {
        SentPanel.Children.Clear();
        IReadOnlyList<Outbox.SentLine> lines;
        try { lines = Outbox.Recent(6); } catch (Exception) { lines = Array.Empty<Outbox.SentLine>(); }
        if (lines.Count == 0)
        {
            SentPanel.Children.Add(new TextBlock { Classes = { "muted" }, Text = "Nothing written yet." });
            return;
        }
        foreach (var line in lines)
        {
            var grid = new Grid { ColumnDefinitions = new ColumnDefinitions("12,64,72,*"), MinHeight = 24 };
            var lamp = new Lamp { Size = 8, Fill = line.Kind switch { "approve" => Palette.Brush("PositiveBrush"), "reject" => Palette.Brush("NegativeBrush"), _ => Palette.Brush("LampOffBrush") }, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(2, 0, 0, 0) };
            var time = new TextBlock { Classes = { "mono" }, Text = line.At is DateTimeOffset at ? at.ToLocalTime().ToString("HH:mm:ss", CultureInfo.InvariantCulture) : "--:--:--", VerticalAlignment = VerticalAlignment.Center };
            var kind = new TextBlock { Classes = { "mono" }, Text = line.Kind, VerticalAlignment = VerticalAlignment.Center };
            var subject = new TextBlock { Classes = { "secondary" }, Text = line.Subject, VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis };
            Grid.SetColumn(lamp, 0);
            Grid.SetColumn(time, 1);
            Grid.SetColumn(kind, 2);
            Grid.SetColumn(subject, 3);
            grid.Children.Add(lamp);
            grid.Children.Add(time);
            grid.Children.Add(kind);
            grid.Children.Add(subject);
            SentPanel.Children.Add(grid);
        }
    }

    // ----- the status bar -----

    private void SetStatus(IBrush? lamp, string text, TimeSpan? hold = null)
    {
        StatusLamp.Fill = lamp;
        StatusText.Text = text;
        _transientStatus = hold is null ? null : text;
        _transientUntil = hold is null ? DateTimeOffset.MinValue : DateTimeOffset.Now + hold.Value;
        if (hold is null) _transientStatus = null;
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
