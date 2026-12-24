using Avalonia;
using Avalonia.Controls;
using Avalonia.Media;

namespace EcosystemUi;

/** The theme of the panel: the monospaced family for measurements, and the brushes of the palette by their keys. */
public static class Palette
{
    public static readonly FontFamily Mono = new("Cascadia Mono, Consolas");

    /** A brush of the palette for the theme in force; null when no application is loaded (the selftest). */
    public static IBrush? Brush(string key)
    {
        var app = Application.Current;
        if (app is null) return null;
        return app.TryGetResource(key, app.ActualThemeVariant, out var value) ? value as IBrush : null;
    }

    /** The colour of a state word of the facts: green, amber, red; stale and every other word are the grey of a lamp at rest. */
    public static IBrush? State(string state) => state switch
    {
        "green" => Brush("PositiveBrush"),
        "amber" => Brush("AmberBrush"),
        "red" => Brush("NegativeBrush"),
        _ => Brush("LampOffBrush")
    };

    /** The colour of a letter of a Reading banner. */
    public static IBrush? Letter(string letter) => letter switch
    {
        "G" => Brush("PositiveBrush"),
        "A" => Brush("AmberBrush"),
        "R" => Brush("NegativeBrush"),
        _ => Brush("LampOffBrush")
    };
}

/** A lamp: a disc, or a disc inside a ring for the banner. The colour is the state; there is no text on it. */
public sealed class Lamp : Control
{
    public static readonly StyledProperty<IBrush?> FillProperty = AvaloniaProperty.Register<Lamp, IBrush?>(nameof(Fill));
    public static readonly StyledProperty<double> SizeProperty = AvaloniaProperty.Register<Lamp, double>(nameof(Size), 8.0);
    public static readonly StyledProperty<bool> RingProperty = AvaloniaProperty.Register<Lamp, bool>(nameof(Ring));

    public IBrush? Fill { get => GetValue(FillProperty); set => SetValue(FillProperty, value); }
    public double Size { get => GetValue(SizeProperty); set => SetValue(SizeProperty, value); }
    public bool Ring { get => GetValue(RingProperty); set => SetValue(RingProperty, value); }

    static Lamp() => AffectsRender<Lamp>(FillProperty, RingProperty);

    protected override Size MeasureOverride(Size availableSize) => new(Size, Size);

    public override void Render(DrawingContext context)
    {
        if (Fill is null) return;
        var size = Size;
        var outer = new Rect(new Size(size, size));
        if (Ring)
        {
            var disc = size * 0.34;
            var d = new Rect(new Point((size - disc) / 2, (size - disc) / 2), new Size(disc, disc));
            context.DrawEllipse(Fill, null, d);
            context.DrawEllipse(null, new Pen(Fill, 1), outer.Deflate(0.5));
        }
        else
        {
            context.DrawEllipse(Fill, null, outer.Deflate(1));
        }
    }
}
