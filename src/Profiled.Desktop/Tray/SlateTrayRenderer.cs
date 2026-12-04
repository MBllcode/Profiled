using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace Profiled.Desktop.Tray;

/// <summary>
/// Draws the tray menu in the Retro Digital direction of the main window: a petrol plate with chamfered corners and a
/// rim lit along the top, quiet separators, and the copper selection surface of the dashboard for the hovered item.
/// </summary>
internal sealed class SlateTrayRenderer() : ToolStripProfessionalRenderer(new SlateColors())
{
    internal static readonly Color Surface = Color.FromArgb(0x11, 0x25, 0x2E);
    internal static readonly Color Text = Color.FromArgb(0xF1, 0xE5, 0xCD);
    internal static readonly Color TextMuted = Color.FromArgb(0x82, 0x97, 0x9F);
    private static readonly Color TextSecondary = Color.FromArgb(0xAB, 0xBC, 0xC0);
    private static readonly Color SelectedText = Color.FromArgb(0xF6, 0xEC, 0xDC);
    private static readonly Color Rim = Color.FromArgb(0x34, 0x4D, 0x56);
    private static readonly Color RimLit = Color.FromArgb(0x5B, 0x76, 0x7E);
    private static readonly Color Line = Color.FromArgb(0x1F, 0x36, 0x3F);
    private static readonly Color SelectedTop = Color.FromArgb(0x7A, 0x4C, 0x36);
    private static readonly Color SelectedBottom = Color.FromArgb(0x68, 0x41, 0x2F);
    private static readonly Color SelectedRim = Color.FromArgb(0x4A, 0x28, 0x1C);
    private static readonly Color SelectedLit = Color.FromArgb(0x9A, 0x66, 0x4A);
    private static readonly Color Copper = Color.FromArgb(0xD0, 0x9A, 0x72);

    internal static float Scale(ToolStripItem item) => (item.Owner?.DeviceDpi ?? 96) / 96f;

    private static float Scale(ToolStrip strip) => strip.DeviceDpi / 96f;

    /// <summary>A rectangle with its four corners cut at 45 degrees, the shape of every plate in Profiled.</summary>
    internal static GraphicsPath Chamfer(RectangleF bounds, float cut)
    {
        var path = new GraphicsPath();
        path.AddPolygon(new[]
        {
            new PointF(bounds.Left + cut, bounds.Top), new PointF(bounds.Right - cut, bounds.Top),
            new PointF(bounds.Right, bounds.Top + cut), new PointF(bounds.Right, bounds.Bottom - cut),
            new PointF(bounds.Right - cut, bounds.Bottom), new PointF(bounds.Left + cut, bounds.Bottom),
            new PointF(bounds.Left, bounds.Bottom - cut), new PointF(bounds.Left, bounds.Top + cut),
        });
        return path;
    }

    /// <summary>Clips the menu window to its chamfered plate, recomputed whenever the menu is resized.</summary>
    internal static void ShapeDropDown(ToolStripDropDown dropDown)
    {
        dropDown.DropShadowEnabled = false;
        void Reshape(object? sender, EventArgs args)
        {
            var cut = (int)Math.Round(5 * Scale(dropDown));
            using var path = Chamfer(new RectangleF(0, 0, dropDown.Width, dropDown.Height), cut);
            var previous = dropDown.Region;
            dropDown.Region = new Region(path);
            previous?.Dispose();
        }

        dropDown.SizeChanged += Reshape;
        dropDown.Opening += Reshape;
        dropDown.HandleCreated += (_, _) => DisableSystemRounding(dropDown.Handle);
        if (dropDown.IsHandleCreated) DisableSystemRounding(dropDown.Handle);
    }

    // Windows 11 rounds popup menus on its own, which would hide the chamfered corners of the plate.
    private static void DisableSystemRounding(nint window)
    {
        const int cornerPreference = 33; // DWMWA_WINDOW_CORNER_PREFERENCE
        var doNotRound = 1; // DWMWCP_DONOTROUND
        _ = DwmSetWindowAttribute(window, cornerPreference, ref doNotRound, sizeof(int));
    }

    [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(nint window, int attribute, ref int value, int size);

    protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs args)
    {
        using var surface = new SolidBrush(Surface);
        args.Graphics.FillRectangle(surface, args.AffectedBounds);
        foreach (ToolStripItem item in args.ToolStrip.Items)
        {
            if (item is TrayBrandItem brand && brand.Available)
            {
                brand.PaintHead(args.Graphics, args.ToolStrip.Width);
            }
        }
    }

    protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs args)
    {
        var graphics = args.Graphics;
        var scale = Scale(args.ToolStrip);
        var cut = (float)Math.Round(5 * scale);
        var bounds = new RectangleF(0, 0, args.ToolStrip.Width - 1, args.ToolStrip.Height - 1);
        graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = Chamfer(bounds, cut))
        using (var rim = new Pen(Rim))
        {
            graphics.DrawPath(rim, path);
        }

        // The lit top edge fades out before the corners, as on every raised plate of the window.
        var lit = new RectangleF(cut + 4 * scale, 1, Math.Max(1, bounds.Width - 2 * cut - 8 * scale), 1);
        using var fade = new LinearGradientBrush(lit, Color.Transparent, Color.Transparent, LinearGradientMode.Horizontal)
        {
            InterpolationColors = new ColorBlend
            {
                Colors = [Color.FromArgb(0, RimLit), RimLit, RimLit, Color.FromArgb(0, RimLit)],
                Positions = [0f, .2f, .8f, 1f],
            },
        };
        graphics.SmoothingMode = SmoothingMode.None;
        graphics.FillRectangle(fade, lit);
    }

    protected override void OnRenderImageMargin(ToolStripRenderEventArgs args)
    {
        // The margin keeps the plate's single matte surface.
    }

    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs args)
    {
        if (!args.Item.Enabled || (!args.Item.Selected && !args.Item.Pressed))
        {
            return;
        }

        var scale = Scale(args.Item);
        var bounds = new RectangleF(4 * scale, 1, args.Item.Width - 8 * scale - 1, args.Item.Height - 3);
        if (bounds.Width <= 2 || bounds.Height <= 2)
        {
            return;
        }

        var graphics = args.Graphics;
        var cut = (float)Math.Round(3 * scale);
        graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = Chamfer(bounds, cut))
        {
            using var face = new LinearGradientBrush(bounds, SelectedTop, SelectedBottom, LinearGradientMode.Vertical);
            graphics.FillPath(face, path);
            using var rim = new Pen(SelectedRim);
            graphics.DrawPath(rim, path);
        }

        // A short lit line across the top of the copper face; it stops before the chamfers.
        graphics.SmoothingMode = SmoothingMode.None;
        var lit = new RectangleF(bounds.Left + cut + 2 * scale, bounds.Top + 1, Math.Max(1, bounds.Width - 2 * cut - 4 * scale), 1);
        using var fade = new LinearGradientBrush(lit, Color.Transparent, Color.Transparent, LinearGradientMode.Horizontal)
        {
            InterpolationColors = new ColorBlend
            {
                Colors = [Color.FromArgb(0, SelectedLit), SelectedLit, SelectedLit, Color.FromArgb(0, SelectedLit)],
                Positions = [0f, .15f, .85f, 1f],
            },
        };
        graphics.FillRectangle(fade, lit);
    }

    /// <summary>One left edge for the text of every item (and the head's icon), so the menu reads as one column.</summary>
    internal static int TextLeft(ToolStripItem item) => (int)Math.Round(14 * Scale(item));

    private static int CheckIndent(ToolStripItem item) =>
        item.Owner is ToolStripDropDown { OwnerItem: not null } ? (int)Math.Round(16 * Scale(item)) : 0;

    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs args)
    {
        if (args.Item is not ToolStripMenuItem)
        {
            base.OnRenderItemText(args);
            return;
        }

        // The text is placed here rather than by the system layout, which leaves uneven room for images and checks.
        var item = args.Item;
        var scale = Scale(item);
        var left = TextLeft(item) + CheckIndent(item);
        var right = (int)Math.Round((item is ToolStripMenuItem { HasDropDownItems: true } ? 26 : 14) * scale);
        var bounds = new Rectangle(left, 0, Math.Max(1, item.Width - left - right), item.Height);
        var color = !item.Enabled ? TextMuted : item.Selected || item.Pressed ? SelectedText : Text;
        if (item is ToolStripMenuItem { Checked: true })
        {
            // The running profile is marked with a small copper chamfered square in the indent, not a system tick.
            var size = 7 * scale;
            var square = new RectangleF(TextLeft(item), (item.Height - size) / 2f, size, size);
            args.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using var path = Chamfer(square, 2 * scale);
            using var copper = new SolidBrush(item.Selected ? SelectedText : Copper);
            args.Graphics.FillPath(copper, path);
        }

        TextRenderer.DrawText(args.Graphics, args.Text, args.TextFont, bounds, color,
            TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
    }

    protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs args)
    {
        var y = args.Item.Height / 2;
        using var line = new Pen(Line);
        args.Graphics.DrawLine(line, TextLeft(args.Item), y, args.Item.Width - TextLeft(args.Item), y);
    }

    protected override void OnRenderArrow(ToolStripArrowRenderEventArgs args)
    {
        // A thin chevron like the line icons of the window, instead of the filled system triangle.
        if (args.Item is null) return;
        var scale = Scale(args.Item);
        // Centred on the row and kept to the same right inset as the text, wherever the system places the arrow box.
        var centre = new PointF(args.Item.Width - 14 * scale, args.Item.Height / 2f);
        var half = 3f * scale;
        var graphics = args.Graphics;
        graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using var pen = new Pen(args.Item.Selected ? SelectedText : TextSecondary, 1.5f * scale)
        {
            StartCap = LineCap.Round,
            EndCap = LineCap.Round,
            LineJoin = LineJoin.Round,
        };
        graphics.DrawLines(pen, new[]
        {
            new PointF(centre.X - half / 2, centre.Y - half),
            new PointF(centre.X + half / 2, centre.Y),
            new PointF(centre.X - half / 2, centre.Y + half),
        });
    }

    private sealed class SlateColors : ProfessionalColorTable
    {
        public override Color ToolStripDropDownBackground => Surface;
        public override Color ImageMarginGradientBegin => Surface;
        public override Color ImageMarginGradientMiddle => Surface;
        public override Color ImageMarginGradientEnd => Surface;
        public override Color MenuBorder => Rim;
        public override Color MenuItemBorder => SelectedRim;
        public override Color MenuItemSelected => SelectedBottom;
        public override Color MenuItemSelectedGradientBegin => SelectedTop;
        public override Color MenuItemSelectedGradientEnd => SelectedBottom;
        public override Color MenuItemPressedGradientBegin => SelectedTop;
        public override Color MenuItemPressedGradientMiddle => SelectedBottom;
        public override Color MenuItemPressedGradientEnd => SelectedBottom;
        public override Color CheckBackground => Surface;
        public override Color CheckSelectedBackground => SelectedBottom;
        public override Color SeparatorDark => Line;
        public override Color SeparatorLight => Surface;
    }
}
