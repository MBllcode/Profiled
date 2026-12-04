using Profiled.Desktop.Windowing;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using Media = System.Windows.Media;

namespace Profiled.Desktop.Tray;

/// <summary>
/// The head of the tray menu: the application icon and "Profiled" in the outlines of the title bar wordmark, on the
/// title bar's own lighter surface closed by a thin line. It only names the menu and cannot be selected.
/// </summary>
internal sealed class TrayBrandItem : ToolStripItem
{
    private static readonly Color HeadTop = Color.FromArgb(0x17, 0x31, 0x3A);
    private static readonly Color HeadBottom = Color.FromArgb(0x13, 0x2A, 0x32);
    private static readonly Color HeadLine = Color.FromArgb(0x2A, 0x44, 0x4D);

    private readonly GraphicsPath? _wordmark;
    private Bitmap? _icon;
    private int _iconSize;

    public TrayBrandItem()
    {
        _wordmark = LoadWordmark();
        AccessibleName = "Profiled";
        AccessibleRole = AccessibleRole.StaticText;
        Text = "Profiled";
    }

    public override bool CanSelect => false;

    public override Size GetPreferredSize(Size constrainingSize)
    {
        var scale = SlateTrayRenderer.Scale(this);
        return new Size((int)(120 * scale), (int)Math.Round(34 * scale));
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        // The menu background paints the head across the whole plate; see PaintHead.
    }

    /// <summary>Paints the head band from rim to rim of the menu, above and behind this item.</summary>
    internal void PaintHead(Graphics graphics, int menuWidth)
    {
        var scale = SlateTrayRenderer.Scale(this);
        var bottom = Bounds.Bottom;
        var face = new Rectangle(0, 0, menuWidth, bottom);
        using (var surface = new LinearGradientBrush(face, HeadTop, HeadBottom, LinearGradientMode.Vertical))
        {
            graphics.FillRectangle(surface, face);
        }

        using (var line = new Pen(HeadLine))
        {
            graphics.DrawLine(line, 0, bottom - 1, menuWidth, bottom - 1);
        }

        var iconSize = (int)Math.Round(18 * scale);
        // The icon starts on the same edge as the text of every item below it.
        var iconLeft = SlateTrayRenderer.TextLeft(this);
        var iconTop = Bounds.Top + (Height - iconSize) / 2;
        graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
        graphics.DrawImage(GetIcon(iconSize), iconLeft, iconTop, iconSize, iconSize);

        if (_wordmark is null)
        {
            TextRenderer.DrawText(graphics, "Profiled", Font, new Point(iconLeft + iconSize + (int)(8 * scale), iconTop), SlateTrayRenderer.Text);
            return;
        }

        // The wordmark has no descenders, so its ink box is the cap height and centres on the head as it is.
        var bounds = _wordmark.GetBounds();
        var height = 11 * scale;
        var ratio = height / bounds.Height;
        using var transform = new Matrix();
        transform.Translate(iconLeft + iconSize + 8 * scale, Bounds.Top + (Height - height) / 2f);
        transform.Scale(ratio, ratio);
        transform.Translate(-bounds.Left, -bounds.Top);
        using var path = (GraphicsPath)_wordmark.Clone();
        path.Transform(transform);
        graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using var ink = new SolidBrush(SlateTrayRenderer.Text);
        graphics.FillPath(ink, path);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _wordmark?.Dispose();
            _icon?.Dispose();
        }

        base.Dispose(disposing);
    }

    private Bitmap GetIcon(int size)
    {
        if (_icon is not null && _iconSize == size) return _icon;
        _icon?.Dispose();
        using var icon = AppIcons.LoadTray(new Size(size, size));
        _icon = icon.ToBitmap();
        _iconSize = size;
        return _icon;
    }

    /// <summary>Converts the shared WPF wordmark (straight segments only) into a GDI+ path.</summary>
    private static GraphicsPath? LoadWordmark()
    {
        if (System.Windows.Application.Current?.TryFindResource("BrandWordmark") is not Media.Geometry geometry)
        {
            return null;
        }

        var path = new GraphicsPath(FillMode.Winding);
        foreach (var figure in geometry.GetFlattenedPathGeometry().Figures)
        {
            var points = new List<PointF> { ToPoint(figure.StartPoint) };
            foreach (var segment in figure.Segments)
            {
                switch (segment)
                {
                    case Media.LineSegment line:
                        points.Add(ToPoint(line.Point));
                        break;
                    case Media.PolyLineSegment polyline:
                        points.AddRange(polyline.Points.Select(ToPoint));
                        break;
                }
            }

            if (points.Count > 2) path.AddPolygon(points.ToArray());
        }

        return path;
    }

    private static PointF ToPoint(System.Windows.Point point) => new((float)point.X, (float)point.Y);
}
