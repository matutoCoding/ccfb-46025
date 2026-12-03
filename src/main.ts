import './ui/styles.css';
import { App } from './ui/app';
import { Shell } from './ui/Shell';

async function bootstrap() {
  const app = new App();
  const host = document.getElementById('app')!;

  // 尝试恢复上次方案(失败则用内置测试机芯)
  try {
    await app.restoreLast();
  } catch (err) {
    console.warn('恢复历史方案失败,使用默认测试机芯:', err);
  }

  const shell = new Shell(app);
  host.replaceChildren(shell.render());
}

void bootstrap();
