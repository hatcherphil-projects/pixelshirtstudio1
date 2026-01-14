import PixelStudio from "./components/PixelStudio";

export default function App() {
  return (
    <div className="page">
      <header className="header">
        <div className="brand">
          <div className="brandTitle">ThePixelShirt</div>
          <div className="brandSub">Pixel Shirt Studio (MVP)</div>
        </div>
        <a className="link" href="https://thepixelshirt.com" target="_blank" rel="noreferrer">
          thepixelshirt.com
        </a>
      </header>

      <main className="main">
        <PixelStudio />
      </main>

      <footer className="footer">
        <div>Upload → Pixelate → Download pattern PNG.</div>
      </footer>
    </div>
  );
}
