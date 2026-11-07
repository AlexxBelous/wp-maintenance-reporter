const { google } = require('googleapis');

class GoogleSheetsClient {
  constructor() {
    this.auth = null;
    this.sheets = null;
  }

  async authenticate(serviceAccountKey) {
    try {
      const auth = new google.auth.GoogleAuth({
        credentials: JSON.parse(serviceAccountKey),
        scopes: ['https://www.googleapis.com/auth/spreadsheets']
      });
      
      this.auth = await auth.getClient();
      this.sheets = google.sheets({ version: 'v4', auth: this.auth });
      
      console.log('✅ Успешная аутентификация в Google Sheets API');
      return true;
    } catch (error) {
      console.error('❌ Ошибка аутентификации Google Sheets:', error.message);
      throw error;
    }
  }

  async findColumnByUrl(spreadsheetId, url) {
    try {
      const res = await this.sheets.spreadsheets.values.get({
        spreadsheetId,
        range: '3:3' // Ищем URL в третьей строке
      });

      if (!res.data.values || res.data.values.length === 0) {
        throw new Error('Третья строка таблицы пуста');
      }

      const headerRow = res.data.values[0];
      const columnIndex = headerRow.findIndex(u => u && u.includes(url));
      
      if (columnIndex === -1) {
        throw new Error(`URL ${url} не найден в третьей строке таблицы`);
      }

      const columnNumber = columnIndex + 1; // +1 для перевода индекса в номер колонки
      console.log(`✅ Найдена колонка ${columnNumber} для сайта ${url}`);
      return columnNumber;
    } catch (error) {
      console.error(`❌ Ошибка поиска колонки для ${url}:`, error.message);
      throw error;
    }
  }

  async clearColumn(spreadsheetId, columnNumber, sheetId = 0) {
    try {
      const columnLetter = this._numberToLetter(columnNumber);
      
      // Очищаем диапазон с 5 строки по 100 строку
      await this.sheets.spreadsheets.values.clear({
        spreadsheetId,
        range: `${columnLetter}5:${columnLetter}100`
      });

      console.log(`✅ Колонка ${columnLetter} очищена`);
    } catch (error) {
      console.error('❌ Ошибка очистки колонки:', error.message);
      throw error;
    }
  }

  async writeResults(spreadsheetId, columnNumber, updates) {
    try {
      const columnLetter = this._numberToLetter(columnNumber);
      
      if (updates.length === 0) {
        console.log(`ℹ️ Нет обновлений для записи в колонку ${columnLetter}`);
        return;
      }

      // Формируем значения для записи
      const values = updates.map(plugin => [
        `${plugin.name}: ${plugin.current_version} → ${plugin.new_version}`
      ]);

      // Записываем результаты начиная с 5 строки
      await this.sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${columnLetter}5:${columnLetter}${4 + updates.length}`,
        valueInputOption: 'RAW',
        requestBody: {
          values
        }
      });

      console.log(`✅ Записано ${updates.length} обновлений в колонку ${columnLetter}`);
    } catch (error) {
      console.error('❌ Ошибка записи результатов:', error.message);
      throw error;
    }
  }

  async writeErrorMessage(spreadsheetId, columnNumber, errorMessage) {
    try {
      const columnLetter = this._numberToLetter(columnNumber);
      
      await this.sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${columnLetter}5`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [[`❌ Ошибка: ${errorMessage}`]]
        }
      });

      console.log(`⚠️ Записана ошибка в колонку ${columnLetter}`);
    } catch (error) {
      console.error('❌ Ошибка записи сообщения об ошибке:', error.message);
      throw error;
    }
  }

  _numberToLetter(num) {
    let letter = '';
    while (num > 0) {
      num--;
      letter = String.fromCharCode(65 + (num % 26)) + letter;
      num = Math.floor(num / 26);
    }
    return letter;
  }
}

module.exports = new GoogleSheetsClient();
